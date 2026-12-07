import importlib.machinery
import importlib.util
import os
import json
import socket
import subprocess
import tempfile
import unittest
from pathlib import Path
from unittest import mock

HERE = Path(__file__).resolve().parent
loader = importlib.machinery.SourceFileLoader("gate", str(HERE / "gate"))
spec = importlib.util.spec_from_loader("gate", loader)
gate = importlib.util.module_from_spec(spec)
loader.exec_module(gate)


class GateTest(unittest.TestCase):
    def test_free_port_is_bindable_and_distinct_while_held(self):
        first = gate.free_port()
        self.assertTrue(1 <= first <= 65535)
        with socket.socket() as held:
            held.bind(("127.0.0.1", first))
            self.assertNotEqual(gate.free_port(), first)

    def test_set_port_in_use_exits(self):
        with socket.socket() as held:
            held.bind(("127.0.0.1", 0))
            held.listen()
            port = held.getsockname()[1]
            with mock.patch.dict(os.environ, {"PORT": str(port)}), \
                    mock.patch.object(gate.subprocess, "run") as run:
                with self.assertRaises(SystemExit) as ctx:
                    gate.choose_port()
            self.assertEqual(ctx.exception.code, 2)
            run.assert_not_called()

    def test_invalid_port_exits(self):
        for bad in ("abc", "0", "70000"):
            with mock.patch.dict(os.environ, {"PORT": bad}):
                with self.assertRaises(SystemExit):
                    gate.choose_port()

    def test_run_checks_passes_port(self):
        with tempfile.TemporaryDirectory() as d:
            stub = Path(d) / "checks.sh"
            stub.write_text('echo "got $PORT"\n')
            with mock.patch.object(gate, "CHECKS", stub):
                code, log, _ = gate.run_checks(d, 4321)
        self.assertEqual(code, 0)
        self.assertEqual(log.splitlines()[0], "Port 4321 (PORT passed to checks.sh)")
        self.assertIn("got 4321", log)


def sh(cwd, *args):
    subprocess.run(args, cwd=cwd, check=True, capture_output=True)


def lines(n, word="x"):
    return "".join(f"{word}{i}\n" for i in range(n))


class SizeTest(unittest.TestCase):
    def branch(self, d, files):
        sh(d, "git", "init", "-q", "-b", "main")
        sh(d, "git", "config", "user.email", "t@example.com")
        sh(d, "git", "config", "user.name", "t")
        Path(d, "keep.txt").write_text("base\n")
        sh(d, "git", "add", "-A")
        sh(d, "git", "commit", "-qm", "base")
        sh(d, "git", "update-ref", "refs/remotes/origin/main", "HEAD")
        for name, text in files.items():
            Path(d, name).parent.mkdir(parents=True, exist_ok=True)
            Path(d, name).write_text(text)
        sh(d, "git", "add", "-A")
        sh(d, "git", "commit", "-qm", "change")

    def test_counts_lines_without_lockfiles(self):
        with tempfile.TemporaryDirectory() as d:
            self.branch(d, {"a.ts": lines(300), "lib/b.ts": lines(200), "package-lock.json": lines(5000),
                            "packages/x/package-lock.json": lines(900), "next-env.d.ts": lines(10)})
            n = gate.branch_size(d)
        self.assertEqual(n, 500)
        summary = gate.size_summary(n)
        self.assertEqual(summary[0], "Size: 500 changed lines (budget 400; lockfiles and generated files excluded)")
        self.assertIn("Size warning: 500 changed lines, over the 400-line budget. Split larger jobs.", summary)

    def test_under_budget_has_no_warning(self):
        with tempfile.TemporaryDirectory() as d:
            self.branch(d, {"a.ts": lines(300), "package-lock.json": lines(5000)})
            n = gate.branch_size(d)
        self.assertEqual(n, 300)
        self.assertEqual(len(gate.size_summary(n)), 1)
        self.assertFalse(any("warning" in s for s in gate.size_summary(n)))

    def test_counts_deletions_and_binary_as_zero(self):
        self.assertEqual(gate.changed_lines("3\t2\ta.ts\n-\t-\timg.png\n7\t1\tpackage-lock.json\n"), 5)


class PrBodyTest(unittest.TestCase):
    BODY = "Closes #113\n\nSummary\n\n## Proof\n..."

    def test_insert_after_first_line(self):
        body = gate.pr_body_with_size(self.BODY, 500)
        lines = body.split("\n")
        self.assertEqual(lines[0], "Closes #113")
        self.assertEqual(lines[1], "> **Size warning:** 500 changed lines, over the 400-line budget "
                                   "(lockfiles and generated files excluded). <!-- factory:size -->")
        self.assertEqual("\n".join(lines[:1] + lines[2:]), self.BODY)

    def test_replaced_not_duplicated(self):
        body = gate.pr_body_with_size(gate.pr_body_with_size(self.BODY, 500), 600)
        self.assertEqual(body.count("factory:size"), 1)
        self.assertIn("600 changed lines", body)
        self.assertNotIn("500 changed lines", body)

    def test_removed_under_budget(self):
        self.assertEqual(gate.pr_body_with_size(gate.pr_body_with_size(self.BODY, 500), 300), self.BODY)
        self.assertEqual(gate.pr_body_with_size(self.BODY, 400), self.BODY)

    def test_update_writes_only_a_changed_body(self):
        view = subprocess.CompletedProcess([], 0, self.BODY + "\n", "")
        with mock.patch.object(gate.subprocess, "run", return_value=view) as run:
            gate.update_pr_size(7, 300)
        self.assertEqual(run.call_count, 1)
        with mock.patch.object(gate.subprocess, "run", return_value=view) as run:
            gate.update_pr_size(7, 500)
        self.assertEqual(run.call_args_list[1].args[0][:4], ["gh", "pr", "edit", "7"])
        with mock.patch.object(gate.subprocess, "run") as run:
            gate.update_pr_size(None, 500)
        run.assert_not_called()


class VerdictTest(unittest.TestCase):
    def run_gate(self, code, protected):
        with tempfile.TemporaryDirectory() as d:
            factory = Path(d)
            job_dir = factory / "jobs" / "001-x"
            (job_dir / "round-1").mkdir(parents=True)
            (job_dir / "job.json").write_text(json.dumps({"worktree": d, "round": 1, "pr": 7}))
            failed = subprocess.CompletedProcess([], 1, "", "gh: not logged in")
            with mock.patch.object(gate, "FACTORY", factory), \
                    mock.patch.object(gate, "git", return_value="abc1234\n"), \
                    mock.patch.object(gate, "protected_changes", return_value=protected), \
                    mock.patch.object(gate, "branch_size", return_value=900), \
                    mock.patch.object(gate, "choose_port", return_value=4000), \
                    mock.patch.object(gate, "run_checks", return_value=(code, "log\n", 1)), \
                    mock.patch.object(gate.subprocess, "run", return_value=failed) as run:
                with self.assertRaises(SystemExit) as ctx:
                    gate.gate("001-x", merge=False)
            gh_calls = [c.args[0] for c in run.call_args_list]
            checks = (job_dir / "round-1" / "checks.md").read_text()
        return ctx.exception.code, checks, gh_calls

    def test_over_budget_passes_when_checks_pass_and_gh_fails(self):
        code, checks, gh_calls = self.run_gate(0, [])
        self.assertEqual(code, 0)
        self.assertTrue(checks.startswith("GATE: PASS\n"))
        self.assertIn("- Size warning: 900 changed lines", checks)
        self.assertEqual(gh_calls[0][:3], ["gh", "pr", "view"])

    def test_verdict_follows_checks_and_protected_paths(self):
        self.assertEqual(self.run_gate(1, [])[0], 1)
        self.assertEqual(self.run_gate(0, ["M factory/checks.sh"])[0], 1)


class TraceGateTest(unittest.TestCase):
    SPEC = ("# S\n\n## Requirements\n- AC7: not a criterion\n\n## Acceptance criteria\n"
            "- AC1: one\n- AC2: two\n\n## Out of scope\n- AC9: not a criterion\n")

    def run_gate(self, spec, build, files, code=0):
        with tempfile.TemporaryDirectory() as d:
            factory = Path(d) / "factory"
            worktree = Path(d) / "wt"
            job_dir = factory / "jobs" / "001-x"
            (job_dir / "round-1").mkdir(parents=True)
            (job_dir / "job.json").write_text(json.dumps({"worktree": str(worktree), "round": 1, "pr": None}))
            if spec is not None:
                (job_dir / "spec.md").write_text(spec)
            if build is not None:
                (job_dir / "build.md").write_text(build)
            for name, text in files.items():
                (worktree / name).parent.mkdir(parents=True, exist_ok=True)
                (worktree / name).write_text(text)
            with mock.patch.object(gate, "FACTORY", factory), \
                    mock.patch.object(gate, "git", return_value="abc1234\n"), \
                    mock.patch.object(gate, "protected_changes", return_value=[]), \
                    mock.patch.object(gate, "branch_size", return_value=10), \
                    mock.patch.object(gate, "choose_port", return_value=4000), \
                    mock.patch.object(gate, "run_checks", return_value=(code, "log\n", 1)), \
                    mock.patch.object(gate.subprocess, "run") as run:
                with self.assertRaises(SystemExit) as ctx:
                    gate.gate("001-x", merge=False)
            run.assert_not_called()
            return ctx.exception.code, (job_dir / "round-1" / "checks.md").read_text()

    def build(self, *rows):
        return ("STATUS: READY\n\n## Log\n\n## Criteria trace\n| Criterion | Test |\n|---|---|\n"
                + "".join(f"| {c} | {t} |\n" for c, t in rows))

    PY = {"factory/bin/test_x.py": "class T:\n    def test_x(self):\n        pass\n"}

    def test_missing_criterion_fails(self):
        code, checks = self.run_gate(self.SPEC, self.build(("AC1", "factory/bin/test_x.py::test_x")), self.PY)
        self.assertEqual(code, 1)
        self.assertTrue(checks.startswith("GATE: FAIL\n"))
        self.assertIn("- Criteria trace: 1 problem\n", checks)
        self.assertIn("- AC2: no row in build.md's trace table\n", checks)
        self.assertNotIn("AC7", checks)
        self.assertNotIn("AC9", checks)

    def test_undeclared_test_name_fails(self):
        files = {**self.PY, "lib/a.test.ts": 'it("adds one", () => {});\nit("adds one more", () => {});\n'}
        build = self.build(("AC1", "factory/bin/test_x.py::test_x"), ("AC2", "lib/a.test.ts::adds"))
        code, checks = self.run_gate(self.SPEC, build, files)
        self.assertEqual(code, 1)
        self.assertTrue(checks.startswith("GATE: FAIL\n"))
        self.assertIn("- AC2: lib/a.test.ts::adds: no test named `adds` in lib/a.test.ts\n", checks)

    def test_missing_file_fails(self):
        build = self.build(("AC1", "factory/bin/test_x.py::test_x"), ("AC2", "lib/gone.test.ts::adds one"))
        code, checks = self.run_gate(self.SPEC, build, self.PY)
        self.assertEqual(code, 1)
        self.assertIn("- AC2: lib/gone.test.ts::adds one: lib/gone.test.ts does not exist\n", checks)

    def test_no_trace_table_fails(self):
        code, checks = self.run_gate(self.SPEC, "STATUS: READY\n\n## Log\n", {})
        self.assertEqual(code, 1)
        self.assertIn("- build.md has no `## Criteria trace` table\n", checks)

    def test_complete_trace_passes(self):
        spec = self.SPEC.replace("- AC2: two\n", "- AC2: two\n- AC3: three\n- AC4: four\n")
        files = {**self.PY,
                 "lib/a.test.ts": 'describe("a", () => {\n  it("adds one", () => {});\n'
                                  "  test.skip('skips one', () => {});\n});\n",
                 "e2e/a.spec.ts": "test(`plays`, async ({ page }) => {});\n"}
        build = self.build(("AC1", "factory/bin/test_x.py::test_x"), ("AC2", "lib/a.test.ts::adds one"),
                           ("AC3", "lib/a.test.ts::skips one"), ("AC4", "e2e/a.spec.ts::plays"),
                           ("AC4", "lib/a.test.ts::a"))
        code, checks = self.run_gate(spec, build, files)
        self.assertEqual(code, 0)
        self.assertTrue(checks.startswith("GATE: PASS\n"))
        self.assertIn("- Criteria trace: 4 criteria, all traced\n", checks)
        self.assertIn("## Criteria trace\n| Criterion | Test |\n|---|---|\n| AC1 | factory/bin/test_x.py::test_x |", checks)
        self.assertLess(checks.index("## Criteria trace"), checks.index("## checks.sh"))

    def test_skipped_without_ids(self):
        for spec in ("# S\n\n## Acceptance criteria\n1. one\n", None):
            for code in (0, 1):
                exit_code, checks = self.run_gate(spec, None, {}, code=code)
                self.assertEqual(exit_code, code)
                self.assertTrue(checks.startswith("GATE: PASS\n" if code == 0 else "GATE: FAIL\n"))
                self.assertIn("- Criteria trace: skipped (spec.md has no AC ids)\n", checks)


class FixClaimTest(unittest.TestCase):
    def test_fix_lines_and_bug_label_claim_a_fix(self):
        self.assertTrue(gate.fix_claimed("Summary\n\nFixes #12\n", []))
        self.assertTrue(gate.fix_claimed("fixed #3", []))
        self.assertTrue(gate.fix_claimed("  Fix #4 and more", []))
        self.assertTrue(gate.fix_claimed("Closes #12", ["factory", "bug"]))

    def test_closes_resolves_and_mid_sentence_do_not_claim_a_fix(self):
        self.assertFalse(gate.fix_claimed("Closes #12\n", []))
        self.assertFalse(gate.fix_claimed("Resolves #12\n", []))
        self.assertFalse(gate.fix_claimed("This change fixes #12 for good.\n", ["factory"]))
        self.assertFalse(gate.fix_claimed(None, []))


class LedgerChangedTest(unittest.TestCase):
    def test_added_modified_or_renamed_entry_counts(self):
        self.assertTrue(gate.ledger_changed("A\tfactory/learning/020-x.md\n"))
        self.assertTrue(gate.ledger_changed("M\tlib/a.ts\nM\tfactory/learning/003-y.md\n"))
        self.assertTrue(gate.ledger_changed("R087\tdocs/old.md\tfactory/learning/020-x.md\n"))

    def test_deletion_or_other_paths_do_not_count(self):
        self.assertFalse(gate.ledger_changed("D\tfactory/learning/003-y.md\n"))
        self.assertFalse(gate.ledger_changed("M\tfactory/lessons.md\nA\tlib/a.ts\n"))
        self.assertFalse(gate.ledger_changed("R100\tfactory/learning/003-y.md\tdocs/y.md\n"))
        self.assertFalse(gate.ledger_changed(""))


def entry(cls="race", prevention="lesson", status="open"):
    why = "why_not_automated: Judgement.\n" if prevention == "lesson" else ""
    return (f"---\nsource: agent-mistake\nclass: {cls}\narea: [factory]\nescape: review\n"
            f"prevention: {prevention}\n{why}status: {status}\nrefs: []\n---\n# A lesson.\n")


def gh_answer(body, labels=()):
    def answer(args):
        if "body,labels" in args:
            return subprocess.CompletedProcess(args, 0, json.dumps(
                {"body": body, "labels": [{"name": n} for n in labels]}), "")
        return subprocess.CompletedProcess(args, 1, "", "not this call")
    return answer


class LedgerGateTest(unittest.TestCase):
    def run_gate(self, files, pr=None, gh=None, base=None):
        with tempfile.TemporaryDirectory() as d:
            factory = Path(d) / "factory"
            worktree = Path(d) / "wt"
            worktree.mkdir()
            SizeTest().branch(worktree, {**(base or {}), "a.txt": "a\n"})
            sh(worktree, "git", "update-ref", "refs/remotes/origin/main", "HEAD")
            for name, text in {"b.txt": "b\n", **files}.items():
                (worktree / name).parent.mkdir(parents=True, exist_ok=True)
                (worktree / name).write_text(text)
            sh(worktree, "git", "add", "-A")
            sh(worktree, "git", "commit", "-qm", "branch")
            job_dir = factory / "jobs" / "001-x"
            (job_dir / "round-1").mkdir(parents=True)
            (job_dir / "job.json").write_text(json.dumps({"worktree": str(worktree), "round": 1, "pr": pr}))
            real = subprocess.run
            gh_calls = []

            def fake(args, **kwargs):
                if args[0] != "gh":
                    return real(args, **kwargs)
                gh_calls.append(args)
                return gh(args)

            with mock.patch.object(gate, "FACTORY", factory), \
                    mock.patch.object(gate, "choose_port", return_value=4000), \
                    mock.patch.object(gate, "run_checks", return_value=(0, "log\n", 1)), \
                    mock.patch.object(gate.subprocess, "run", side_effect=fake):
                with self.assertRaises(SystemExit) as ctx:
                    gate.gate("001-x", merge=False)
            checks = (job_dir / "round-1" / "checks.md").read_text()
        self.assertLess(checks.index("## Ledger"), checks.index("## checks.sh"))
        return ctx.exception.code, checks, gh_calls

    def test_bug_fix_pr_needs_a_ledger_entry(self):
        code, checks, _ = self.run_gate({}, pr=7, gh=gh_answer("Fixes #5"))
        self.assertEqual(code, 1)
        self.assertTrue(checks.startswith("GATE: FAIL\n"))
        self.assertIn("- Defect fix: claimed, no ledger entry added\n", checks)
        self.assertIn("record the defect with factory/bin/learn add", checks)
        code, checks, _ = self.run_gate({"factory/learning/001-new.md": entry()}, pr=7, gh=gh_answer("Fixes #5"))
        self.assertEqual(code, 0)
        self.assertTrue(checks.startswith("GATE: PASS\n"))
        self.assertIn("- Defect fix: claimed, ledger entry added or updated\n", checks)
        self.assertIn("- Ledger: 1 entry, 0 problems, 0 warnings\n", checks)

    def test_closes_pr_and_job_without_pr_pass(self):
        code, checks, gh_calls = self.run_gate({}, pr=7, gh=gh_answer("Closes #5", ["factory"]))
        self.assertEqual(code, 0)
        self.assertIn("- Defect fix: not claimed\n", checks)
        self.assertEqual(gh_calls[0], ["gh", "pr", "view", "7", "--json", "body,labels"])
        code, checks, gh_calls = self.run_gate({})
        self.assertEqual(code, 0)
        self.assertTrue(checks.startswith("GATE: PASS\n"))
        self.assertIn("- Defect fix: skipped (job has no PR)\n", checks)
        self.assertIn("- Ledger: 0 entries, 0 problems, 0 warnings\n", checks)
        self.assertEqual(gh_calls, [])

    def test_gh_failure_reports_not_checked(self):
        failed = lambda args: subprocess.CompletedProcess(args, 1, "", "HTTP 502: Bad Gateway")
        code, checks, _ = self.run_gate({}, pr=7, gh=failed)
        self.assertEqual(code, 0)
        self.assertTrue(checks.startswith("GATE: PASS\n"))
        self.assertIn("- Defect fix: not checked (`gh pr view 7` failed: HTTP 502: Bad Gateway)\n", checks)

    def test_prevented_check_target_must_exist_in_worktree(self):
        target = "factory/bin/only-in-this-worktree.test.ts"
        self.assertFalse((gate.REPO / target).exists())
        prevented = entry(prevention=f"check:{target}", status="prevented")
        code, checks, _ = self.run_gate({"factory/learning/001-p.md": prevented})
        self.assertEqual(code, 1)
        self.assertIn(f"- 001-p.md: prevented needs a check: target that exists; not found: {target}\n", checks)
        self.assertIn("- Ledger: 1 entry, 1 problem, 0 warnings\n", checks)
        code, checks, _ = self.run_gate({"factory/learning/001-p.md": prevented, target: "x\n"})
        self.assertEqual(code, 0)
        self.assertTrue(checks.startswith("GATE: PASS\n"))

    def test_repeat_class_warns_at_two_and_fails_at_three(self):
        two = {f"factory/learning/00{i}-u.md": entry("ux") for i in (1, 2)}
        code, checks, _ = self.run_gate(two)
        self.assertEqual(code, 0)
        self.assertIn("- Warning: class ux: 2 entries, none with a check: prevention (fails at 3)\n", checks)
        self.assertIn("- Ledger: 2 entries, 0 problems, 1 warning\n", checks)
        three = {**two, "factory/learning/003-u.md": entry("ux")}
        code, checks, _ = self.run_gate(three)
        self.assertEqual(code, 1)
        self.assertIn("\n- class ux: 3 entries, none with a check: prevention\n", checks)
        checked = {**three, "factory/learning/003-u.md": entry("ux", "check:a.txt")}
        code, checks, _ = self.run_gate(checked)
        self.assertEqual(code, 0)
        self.assertNotIn("Warning", checks)
        self.assertIn("## Ledger\nNo problems or warnings.\n", checks)


class ProtectedTest(unittest.TestCase):
    def test_reports_only_modified_protected_files(self):
        with tempfile.TemporaryDirectory() as d:
            SizeTest().branch(d, {"factory/checks.sh": "a\n", "factory/config.json": "{}\n"})
            sh(d, "git", "update-ref", "refs/remotes/origin/main", "HEAD")
            Path(d, "factory/bin").mkdir(parents=True)
            Path(d, "factory/bin/proof").write_text("new\n")
            Path(d, "keep.txt").write_text("changed\n")
            sh(d, "git", "add", "-A")
            sh(d, "git", "commit", "-qm", "safe")
            self.assertEqual(gate.protected_changes(d), [])
            Path(d, "factory/checks.sh").write_text("b\n")
            sh(d, "git", "rm", "-q", "factory/config.json")
            sh(d, "git", "commit", "-qam", "unsafe")
            self.assertEqual(gate.protected_changes(d), ["M factory/checks.sh", "D factory/config.json"])


if __name__ == "__main__":
    unittest.main()
