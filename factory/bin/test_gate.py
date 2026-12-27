import contextlib
import importlib.machinery
import importlib.util
import io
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
proof_loader = importlib.machinery.SourceFileLoader("proof", str(HERE / "proof"))
proof = importlib.util.module_from_spec(importlib.util.spec_from_loader("proof", proof_loader))
proof_loader.exec_module(proof)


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


class InstallRetryTest(unittest.TestCase):
    ENOTEMPTY = "npm error ENOTEMPTY: directory not empty, rmdir 'node_modules/x'"

    def test_enotempty_failure_retries(self):
        self.assertTrue(gate.install_needs_retry(1, self.ENOTEMPTY, False))

    def test_partial_node_modules_failure_retries(self):
        self.assertTrue(gate.install_needs_retry(1, "npm error network", True))

    def test_other_failure_and_success_do_not_retry(self):
        self.assertFalse(gate.install_needs_retry(1, "npm error network", False))
        self.assertFalse(gate.install_needs_retry(0, "", False))
        self.assertFalse(gate.install_needs_retry(0, self.ENOTEMPTY, True))

    def run_install(self, results, complete=True):
        with tempfile.TemporaryDirectory() as d:
            modules = Path(d) / "node_modules"
            modules.mkdir()
            if complete:
                (modules / ".package-lock.json").write_text("{}")
            calls = []

            def fake(args, **kw):
                calls.append(args)
                code, out = results[len(calls) - 1]
                return subprocess.CompletedProcess(args, code, out, "")

            with mock.patch.object(gate.subprocess, "run", side_effect=fake):
                result = gate.run_install(d)
            return result, calls, modules.exists()

    def test_retry_after_enotempty_passes(self):
        (code, log, retry), calls, exists = self.run_install([(1, self.ENOTEMPTY), (0, "ok")])
        self.assertEqual((code, retry), (0, ("ENOTEMPTY", True)))
        self.assertEqual(len(calls), 2)
        self.assertFalse(exists)
        self.assertIn("retrying once", log)

    def test_second_enotempty_is_not_retried_again(self):
        (code, _, retry), calls, _ = self.run_install([(1, self.ENOTEMPTY), (1, self.ENOTEMPTY)])
        self.assertNotEqual(code, 0)
        self.assertEqual(retry, ("ENOTEMPTY", False))
        self.assertEqual(len(calls), 2)

    def test_other_failure_with_complete_node_modules_keeps_it(self):
        (code, _, retry), calls, exists = self.run_install([(1, "npm error network")])
        self.assertEqual((code, retry), (1, None))
        self.assertEqual(len(calls), 1)
        self.assertTrue(exists)


class StaleServerTest(unittest.TestCase):
    def test_warning_names_the_port_when_in_use(self):
        self.assertIn("port 4000", gate.stale_server_warning(4000, in_use=lambda p: True))

    def test_none_when_free(self):
        self.assertIsNone(gate.stale_server_warning(4000, in_use=lambda p: False))


class InstallGateTest(unittest.TestCase):
    def run_gate(self, install, stale=None):
        with tempfile.TemporaryDirectory() as d:
            factory = Path(d)
            job_dir = factory / "jobs" / "001-x"
            (job_dir / "round-1").mkdir(parents=True)
            (job_dir / "job.json").write_text(json.dumps({"worktree": d, "round": 1}))
            with mock.patch.object(gate, "FACTORY", factory), \
                    mock.patch.object(gate, "git", return_value="abc1234\n"), \
                    mock.patch.object(gate, "protected_changes", return_value=[]), \
                    mock.patch.object(gate, "branch_size", return_value=1), \
                    mock.patch.object(gate, "choose_port", return_value=4000), \
                    mock.patch.object(gate, "stale_server_warning", return_value=stale), \
                    mock.patch.object(gate, "run_install", return_value=install), \
                    mock.patch.object(gate, "run_checks", return_value=(0, "log\n", 1)) as checks, \
                    mock.patch.object(gate, "fail_on_base", return_value=([], [])):
                with self.assertRaises(SystemExit) as ctx:
                    gate.gate("001-x", merge=False)
            return (ctx.exception.code, (job_dir / "round-1" / "checks.md").read_text(),
                    (job_dir / "round-1" / "checks.log").read_text(), checks)

    def test_retry_passed_is_recorded(self):
        code, md, log, checks = self.run_gate((0, "install log\n", ("ENOTEMPTY", True)))
        self.assertEqual(code, 0)
        self.assertIn("- Install retried once after ENOTEMPTY: second attempt passed\n", md)
        self.assertTrue(log.startswith("install log\n"))
        checks.assert_called_once()

    def test_retry_failed_fails_the_gate_without_checks(self):
        code, md, log, checks = self.run_gate((1, "install log\n", ("ENOTEMPTY", False)))
        self.assertEqual(code, 1)
        self.assertTrue(md.startswith("GATE: FAIL\n"))
        self.assertIn("- Install retried once after ENOTEMPTY: second attempt failed\n", md)
        self.assertIn("install log", log)
        checks.assert_not_called()

    def test_stale_server_warns_and_still_passes(self):
        warning = "Warning: a server already serves port 4000 and may be reused (for example Playwright's reuseExistingServer)"
        code, md, _, _ = self.run_gate((0, "i\n", None), stale=warning)
        self.assertEqual(code, 0)
        self.assertTrue(md.startswith("GATE: PASS\n"))
        self.assertIn(f"- {warning}\n", md)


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
                    mock.patch.object(gate, "run_install", return_value=(0, "install\n", None)), \
                    mock.patch.object(gate, "stale_server_warning", return_value=None), \
                    mock.patch.object(gate, "run_checks", return_value=(code, "log\n", 1)), \
                    mock.patch.object(gate, "fail_on_base", return_value=([], [])), \
                    mock.patch.object(gate, "ci_check", return_value=("pass", "checks SUCCESS", "")), \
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

    def test_verify_path_hit_fails_the_gate(self):
        code, checks, _ = self.run_gate(0, ["A e2e/verify/001-x.spec.ts"])
        self.assertEqual(code, 1)
        self.assertTrue(checks.startswith("GATE: FAIL\n"))
        self.assertIn("- Protected paths: changed: A e2e/verify/001-x.spec.ts\n", checks)
        self.assertIn("## Protected paths\n- A e2e/verify/001-x.spec.ts\n", checks)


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
                    mock.patch.object(gate, "run_install", return_value=(0, "install\n", None)), \
                    mock.patch.object(gate, "stale_server_warning", return_value=None), \
                    mock.patch.object(gate, "run_checks", return_value=(code, "log\n", 1)), \
                    mock.patch.object(gate, "fail_on_base", return_value=([], [])), \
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
        if "body,labels" in args or args[1:3] == ["issue", "view"]:
            return subprocess.CompletedProcess(args, 0, json.dumps(
                {"body": body, "labels": [{"name": n} for n in labels]}), "")
        return subprocess.CompletedProcess(args, 1, "", "not this call")
    return answer


class LedgerGateTest(unittest.TestCase):
    def run_gate(self, files, pr=None, gh=None, base=None, issue=None, round=1, jobfiles=None,
                 ci=("pass", "checks SUCCESS, supabase SUCCESS", "")):
        self.ci_calls = []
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
            (job_dir / f"round-{round}").mkdir(parents=True)
            (job_dir / "job.json").write_text(json.dumps(
                {"worktree": str(worktree), "round": round, "pr": pr, "issue": issue}))
            for name, text in (jobfiles or {}).items():
                (job_dir / name).parent.mkdir(parents=True, exist_ok=True)
                (job_dir / name).write_text(text)
            real = subprocess.run
            gh_calls = []

            def fake_ci(pr_number, commit):
                self.ci_calls.append(pr_number)
                return ci

            def fake(args, **kwargs):
                if args[0] != "gh":
                    return real(args, **kwargs)
                gh_calls.append(args)
                return gh(args)

            with mock.patch.object(gate, "FACTORY", factory), \
                    mock.patch.object(gate, "choose_port", return_value=4000), \
                    mock.patch.object(gate, "run_install", return_value=(0, "install\n", None)), \
                    mock.patch.object(gate, "stale_server_warning", return_value=None), \
                    mock.patch.object(gate, "run_checks", return_value=(0, "log\n", 1)), \
                    mock.patch.object(gate, "ci_check", side_effect=fake_ci), \
                    mock.patch.object(gate.subprocess, "run", side_effect=fake):
                with self.assertRaises(SystemExit) as ctx:
                    gate.gate("001-x", merge=False)
            path = job_dir / f"round-{round}" / "checks.md"
            checks = path.read_text() if path.exists() else None
            if checks is None:
                return ctx.exception.code, None, gh_calls
        self.assertLess(checks.index("## Ledger"), checks.index("## checks.sh"))
        return ctx.exception.code, checks, gh_calls

    def test_bug_fix_pr_needs_a_ledger_entry_or_a_reason(self):
        code, checks, _ = self.run_gate({}, pr=7, gh=gh_answer("Fixes #5"))
        self.assertEqual(code, 1)
        self.assertTrue(checks.startswith("GATE: FAIL\n"))
        self.assertIn("- Lesson: required (the PR claims a fix), missing\n", checks)
        self.assertIn("record it with factory/bin/learn add", checks)
        self.assertEqual(self.ci_calls, [])
        code, checks, _ = self.run_gate({"factory/learning/001-new.md": entry()}, pr=7, gh=gh_answer("Fixes #5"))
        self.assertEqual(code, 0)
        self.assertIn("- Lesson: required (the PR claims a fix), ledger entry added or updated\n", checks)
        self.assertIn("- Ledger: 1 entry, 0 problems, 0 warnings\n", checks)
        code, checks, _ = self.run_gate({}, pr=7, gh=gh_answer("Fixes #5"),
                                        jobfiles={"build.md": "## No lesson\nA typo.\n"})
        self.assertEqual(code, 0)
        self.assertIn("- Lesson: required (the PR claims a fix), none: A typo.\n", checks)

    def test_earlier_failure_feedback_and_bug_issue_require_a_lesson(self):
        cases = (
            (dict(round=2, jobfiles={"round-1/checks.md": "GATE: FAIL\n"}), "gate failed in round 1"),
            (dict(jobfiles={"feedback-1.md": "# Feedback 1\n"}), "feedback after escalation"),
            (dict(issue=5, gh=gh_answer("", ["bug"])), "the issue is a bug"),
        )
        for kwargs, reason in cases:
            code, checks, _ = self.run_gate({}, **kwargs)
            self.assertEqual(code, 1, reason)
            self.assertIn(f"- Lesson: required ({reason}), missing\n", checks)

    def test_clean_job_needs_no_lesson(self):
        code, checks, gh_calls = self.run_gate({}, pr=7, gh=gh_answer("Closes #5", ["factory"]))
        self.assertEqual(code, 0)
        self.assertIn("- Lesson: not required\n", checks)
        self.assertEqual(gh_calls[0], ["gh", "pr", "view", "7", "--json", "body,labels"])
        code, checks, gh_calls = self.run_gate({}, round=2, jobfiles={"round-1/checks.md": "GATE: PASS\n"})
        self.assertEqual(code, 0)
        self.assertIn("- Lesson: not required\n", checks)
        self.assertEqual(gh_calls, [])

    def test_gh_failure_reports_not_fully_checked(self):
        failed = lambda args: subprocess.CompletedProcess(args, 1, "", "HTTP 502: Bad Gateway")
        code, checks, _ = self.run_gate({}, pr=7, gh=failed)
        self.assertEqual(code, 0)
        self.assertIn("- Lesson: not fully checked (`gh pr view 7` failed: HTTP 502: Bad Gateway)\n", checks)

    def test_ci_failure_fails_the_gate_with_its_log(self):
        code, checks, _ = self.run_gate({}, pr=7, gh=gh_answer("Closes #5"),
                                        ci=("fail", "CI failed on abc1234: supabase FAILURE", "e2e/a.spec.ts:3 failed"))
        self.assertEqual(code, 1)
        self.assertTrue(checks.startswith("GATE: FAIL\n"))
        self.assertIn("- CI: CI failed on abc1234: supabase FAILURE\n", checks)
        self.assertIn("e2e/a.spec.ts:3 failed", checks)
        self.assertEqual(self.ci_calls, [7])

    def test_ci_pass_is_recorded_and_in_the_proof(self):
        code, checks, _ = self.run_gate({}, pr=7, gh=gh_answer("Closes #5"))
        self.assertEqual(code, 0)
        self.assertIn("- CI: checks SUCCESS, supabase SUCCESS\n", checks)
        self.assertIn("CI: checks SUCCESS, supabase SUCCESS", proof.render(checks, "", "", "", ""))

    def test_unknown_ci_writes_no_verdict(self):
        with contextlib.redirect_stderr(io.StringIO()) as err:
            code, checks, _ = self.run_gate({}, pr=7, gh=gh_answer("Closes #5"),
                                            ci=("unknown", "CI was stopped on abc1234", ""))
        self.assertEqual(code, 2)
        self.assertIsNone(checks)
        self.assertIn("run the gate again", err.getvalue())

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

    def test_duplicate_review_later_number_fails(self):
        table = "| # | Call |\n|---|---|\n| 1 | a |\n| 2 | b |\n| 2 | c |\n"
        code, checks, _ = self.run_gate({"docs/review-later.md": table})
        self.assertEqual(code, 1)
        self.assertTrue(checks.startswith("GATE: FAIL\n"))
        self.assertIn("- Review-later row numbers: 1 duplicate\n", checks)
        self.assertIn("## Review-later row numbers\n- review-later.md: row number 2 appears on lines 4 and 5\n", checks)

    def test_unique_or_missing_review_later_passes(self):
        code, checks, _ = self.run_gate({"docs/review-later.md": "| 1 | a |\n| 2 | b |\n"})
        self.assertEqual(code, 0)
        self.assertIn("- Review-later row numbers: no duplicates\n", checks)
        self.assertIn("## Review-later row numbers\nNo problems.\n", checks)
        code, checks, _ = self.run_gate({})
        self.assertEqual(code, 0)
        self.assertIn("## Review-later row numbers\nNo problems.\n", checks)


class ReviewLaterDuplicatesTest(unittest.TestCase):
    def test_lists_each_duplicate_once_with_all_lines(self):
        text = ("# Review later\n\nProse | 3 | here\n| # | Call |\n|---|---|\n"
                "| 3 | a |\n|  4 | b | 3 | x |\n| 3 | c |\n| 3 | d |\n| 4 | e |\n| 5 | 5 |\n")
        with tempfile.TemporaryDirectory() as d:
            (Path(d) / "docs").mkdir()
            (Path(d) / "docs" / "review-later.md").write_text(text)
            self.assertEqual(gate.review_later_duplicates(d), [
                "review-later.md: row number 3 appears on lines 6, 8 and 9",
                "review-later.md: row number 4 appears on lines 7 and 10",
            ])


PASSING = "import unittest\n\n\nclass T(unittest.TestCase):\n    def test_one(self):\n        self.assertTrue(True)\n"
CALC_TEST = ("import unittest\n\nimport calc\n\n\nclass T(unittest.TestCase):\n"
             "    def test_doubles(self):\n        self.assertEqual(calc.double(2), 4)\n\n"
             "    def test_triples(self):\n        self.assertEqual(calc.triple(2), 6)\n\n"
             "    def test_keeps_zero(self):\n        self.assertEqual(calc.double(0), 0)\n")


def waivers(*rows):
    return ("STATUS: READY\n\n## Fail-on-base waivers\n| File | Reason |\n|---|---|\n"
            + "".join(f"| {f} | {r} |\n" for f, r in rows) + "\n## Log\n")


class FailOnBaseGateTest(unittest.TestCase):
    def run_gate(self, files, base=None, build=None):
        with tempfile.TemporaryDirectory() as d:
            factory = Path(d) / "factory"
            worktree = Path(d) / "wt"
            worktree.mkdir()
            SizeTest().branch(worktree, {**(base or {}), "a.txt": "a\n"})
            sh(worktree, "git", "update-ref", "refs/remotes/origin/main", "HEAD")
            for name, text in {"b.txt": "b\n", **files}.items():
                if text is None:
                    (worktree / name).unlink()
                    continue
                (worktree / name).parent.mkdir(parents=True, exist_ok=True)
                (worktree / name).write_text(text)
            sh(worktree, "git", "add", "-A")
            sh(worktree, "git", "commit", "-qm", "branch")
            job_dir = factory / "jobs" / "001-x"
            (job_dir / "round-1").mkdir(parents=True)
            (job_dir / "job.json").write_text(json.dumps({"worktree": str(worktree), "round": 1, "pr": None}))
            if build is not None:
                (job_dir / "build.md").write_text(build)
            status = lambda: subprocess.run(["git", "status", "--porcelain", "--ignored"], cwd=worktree,
                                            capture_output=True, text=True, check=True).stdout
            before = status()
            folders = []
            mkdtemp = tempfile.mkdtemp

            def record(**kwargs):
                folders.append(mkdtemp(**kwargs))
                return folders[-1]

            out = io.StringIO()
            with mock.patch.object(gate, "FACTORY", factory), \
                    mock.patch.object(gate, "choose_port", return_value=4000), \
                    mock.patch.object(gate, "run_install", return_value=(0, "install\n", None)), \
                    mock.patch.object(gate, "stale_server_warning", return_value=None), \
                    mock.patch.object(gate, "run_checks", return_value=(0, "log\n", 1)), \
                    mock.patch.object(gate.tempfile, "mkdtemp", side_effect=record), \
                    contextlib.redirect_stdout(out):
                with self.assertRaises(SystemExit) as ctx:
                    gate.gate("001-x", merge=False)
            self.assertEqual(status(), before)
            self.assertTrue(all(not Path(f).exists() for f in folders))
            self.folders = folders
            if ctx.exception.code == 2:
                return 2, None, out.getvalue()
            checks = (job_dir / "round-1" / "checks.md").read_text()
        self.assertLess(checks.index("## Criteria trace"), checks.index("## Fail on base"))
        self.assertLess(checks.index("## Fail on base"), checks.index("## Ledger"))
        summary = gate.section(checks, "Summary").splitlines()
        self.assertTrue(summary[summary.index(next(s for s in summary if s.startswith("- Criteria trace: "))) + 1]
                        .startswith("- Fail on base: "))
        return ctx.exception.code, checks, out.getvalue()

    def test_python_test_passing_on_base_fails_the_gate(self):
        code, checks, printed = self.run_gate({"factory/bin/test_new.py": PASSING})
        self.assertEqual(code, 1)
        self.assertTrue(checks.startswith("GATE: FAIL\n"))
        self.assertIn("## Fail on base\n- factory/bin/test_new.py: passed on base\n", checks)
        self.assertIn("- Fail on base: 1 test file, 0 failed on base, 0 waived, 0 not run (no runner), 1 problem\n",
                      checks)
        self.assertIn("fail on base: factory/bin/test_new.py: passed on base", printed)

    def test_python_test_failing_on_base_passes(self):
        code, checks, _ = self.run_gate(
            {"calc.py": "def double(x):\n    return x * 2\n\n\ndef triple(x):\n    return x * 3\n",
             "factory/bin/test_calc.py": CALC_TEST},
            base={"calc.py": "def double(x):\n    return x\n"})
        self.assertEqual(code, 0)
        self.assertTrue(checks.startswith("GATE: PASS\n"))
        self.assertIn("- factory/bin/test_calc.py: failed on base (2 failing)\n", checks)
        self.assertIn("- Fail on base: 1 test file, 1 failed on base, 0 waived, 0 not run (no runner), 0 problems\n",
                      checks)
        self.assertEqual(len(self.folders), 1)

    def test_import_of_a_branch_module_is_a_load_error_on_base(self):
        test = PASSING.replace("import unittest\n", "import unittest\n\nimport newmod\n")
        code, checks, _ = self.run_gate({"newmod.py": "X = 1\n", "factory/bin/test_newmod.py": test})
        self.assertEqual(code, 0)
        self.assertIn("- factory/bin/test_newmod.py: failed on base (load error on base: "
                      "ModuleNotFoundError: No module named 'newmod')\n", checks)

    def test_other_load_errors_could_not_run_and_fail(self):
        missing = "import unittest\n\nimport not_a_package_anywhere\n"
        code, checks, printed = self.run_gate({"factory/bin/test_pkg.py": missing,
                                               "factory/bin/test_syntax.py": "def oops(:\n"})
        self.assertEqual(code, 1)
        self.assertTrue(checks.startswith("GATE: FAIL\n"))
        self.assertIn("- factory/bin/test_pkg.py: could not run on base: "
                      "ModuleNotFoundError: No module named 'not_a_package_anywhere'\n", checks)
        self.assertIn("- factory/bin/test_syntax.py: could not run on base: SyntaxError: invalid syntax\n", checks)
        self.assertNotIn("passed on base", checks)
        self.assertIn("2 problems", checks)

    def test_waived_file_is_not_run_and_shows_its_reason(self):
        build = waivers(("`factory/bin/test_new.py`", "checks a helper the base lacks"),
                        ("lib/not-checked.test.ts", ""))
        code, checks, _ = self.run_gate({"factory/bin/test_new.py": PASSING}, build=build)
        self.assertEqual(code, 0)
        self.assertIn("- factory/bin/test_new.py: waived: checks a helper the base lacks\n", checks)
        self.assertIn("- Fail on base: 1 test file, 0 failed on base, 1 waived, 0 not run (no runner), 0 problems\n",
                      checks)
        self.assertEqual(self.folders, [])
        self.assertNotIn("lib/not-checked.test.ts", checks)
        rendered = proof.render(checks, "", "", build, "")
        self.assertIn("  - factory/bin/test_new.py: waived: checks a helper the base lacks\n", rendered)

    def test_waiver_without_reason_fails(self):
        code, checks, printed = self.run_gate(
            {"calc.py": "def double(x):\n    return x * 2\n\n\ndef triple(x):\n    return x * 3\n",
             "factory/bin/test_calc.py": CALC_TEST},
            base={"calc.py": "def double(x):\n    return x\n"},
            build=waivers(("factory/bin/test_calc.py", " ")))
        self.assertEqual(code, 1)
        self.assertTrue(checks.startswith("GATE: FAIL\n"))
        self.assertIn("- factory/bin/test_calc.py: failed on base (2 failing)\n"
                      "- factory/bin/test_calc.py: waiver has no reason\n", checks)
        self.assertIn("fail on base: factory/bin/test_calc.py: waiver has no reason", printed)

    def test_e2e_and_pgtap_warn_and_deleted_or_no_tests_skip(self):
        code, checks, _ = self.run_gate({"e2e/new.spec.ts": "test('x', () => {});\n",
                                         "supabase/tests/database/11-new.test.sql": "select 1;\n"})
        self.assertEqual(code, 0)
        self.assertTrue(checks.startswith("GATE: PASS\n"))
        self.assertIn("- e2e/new.spec.ts: not run: no runner in the gate for Playwright\n"
                      "- supabase/tests/database/11-new.test.sql: not run: no runner in the gate for pgTAP\n", checks)
        self.assertIn("- Fail on base: 2 test files, 0 failed on base, 0 waived, 2 not run (no runner), 0 problems\n",
                      checks)
        self.assertEqual(self.folders, [])
        for files, base in (({"factory/bin/test_old.py": None}, {"factory/bin/test_old.py": PASSING}),
                            ({"lib/a.ts": "x\n", "factory/bin/helper.py": "x\n"}, None)):
            code, checks, _ = self.run_gate(files, base=base)
            self.assertEqual(code, 0)
            self.assertIn("- Fail on base: skipped (no added or changed test files)\n", checks)
            self.assertIn("## Fail on base\nSkipped: no added or changed test files.\n", checks)

    def test_base_folder_is_removed_when_the_export_fails(self):
        real = subprocess.run
        fail_archive = lambda args, **kw: (subprocess.CompletedProcess(args, 128, b"", b"fatal: bad ref")
                                           if args[:2] == ["git", "archive"] else real(args, **kw))
        with mock.patch.object(gate.subprocess, "run", side_effect=fail_archive), \
                contextlib.redirect_stderr(io.StringIO()) as err:
            self.assertEqual(self.run_gate({"factory/bin/test_new.py": PASSING})[0], 2)
        self.assertIn("gate: `git archive origin/main` failed: fatal: bad ref", err.getvalue())
        self.assertEqual(len(self.folders), 1)
        self.assertFalse(Path(self.folders[0]).exists())
        with tempfile.TemporaryDirectory() as d:
            SizeTest().branch(d, {"factory/bin/test_new.py": PASSING})
            with mock.patch.object(gate.tempfile, "mkdtemp", side_effect=OSError("disk full")), \
                    contextlib.redirect_stderr(io.StringIO()) as err:
                with self.assertRaises(SystemExit) as ctx:
                    gate.fail_on_base(d, None)
        self.assertEqual(ctx.exception.code, 2)
        self.assertIn("gate: couldn't make a temporary base folder: disk full", err.getvalue())


class FailOnBaseUnitTest(unittest.TestCase):
    def test_vitest_report_maps_failures_passes_and_load_errors(self):
        results = gate.vitest_report((HERE / "fixtures" / "gate" / "vitest.json").read_text(), "/tmp/gate-base-x")
        others = ["lib/new-module.ts"]
        outcome = lambda path: gate.vitest_outcome(path, results.get(path), others)
        self.assertEqual(outcome("lib/a.test.ts"), ("failed on base (2 failing)", "ok"))
        self.assertEqual(outcome("packages/brew-calc/test/unit/b.test.ts"), ("passed on base", "problem"))
        self.assertEqual(outcome("lib/c.test.ts"), (
            "failed on base (load error on base: Cannot find module './new-module' imported from lib/c.test.ts)",
            "ok"))
        self.assertEqual(outcome("lib/d.test.ts"), (
            "could not run on base: Cannot find package 'left-pad-nowhere' imported from lib/d.test.ts", "problem"))
        self.assertEqual(outcome("app/e.test.tsx"),
                         ("could not run on base: Transform failed with 1 error:", "problem"))
        self.assertEqual(outcome("lib/missing.test.ts"),
                         ("could not run on base: no result in the Vitest report", "problem"))

    def test_test_kinds_and_branch_paths(self):
        kinds = {p: gate.test_kind(p) for p in (
            "lib/a.test.ts", "app/x/[id]/b.test.tsx", "scripts/c.test.ts", "packages/brew-calc/test/unit/d.test.ts",
            "factory/bin/test_gate.py", "e2e/a.spec.ts", "supabase/tests/database/01.test.sql",
            "packages/brew-calc/src/d.test.ts", "factory/bin/gate", "lib/a.ts", "docs/test_x.py")}
        self.assertEqual(kinds, {
            "lib/a.test.ts": "vitest", "app/x/[id]/b.test.tsx": "vitest", "scripts/c.test.ts": "vitest",
            "packages/brew-calc/test/unit/d.test.ts": "vitest", "factory/bin/test_gate.py": "python",
            "e2e/a.spec.ts": "Playwright", "supabase/tests/database/01.test.sql": "pgTAP",
            "packages/brew-calc/src/d.test.ts": None, "factory/bin/gate": None, "lib/a.ts": None,
            "docs/test_x.py": None})
        self.assertEqual(gate.branch_paths("A\tlib/a.test.ts\nM\tb.py\nD\tlib/gone.test.ts\n"
                                           "R090\tlib/old.test.ts\tlib/new.test.ts\nC100\tx.ts\ty.ts\n"),
                         ["lib/a.test.ts", "b.py", "lib/new.test.ts", "y.ts"])

    def test_load_errors_blamed_on_branch_files(self):
        others = ["factory/bin/newtool", "factory/bin/helper.py", "lib/batch/format.ts", "lib/new/index.ts"]
        blamed = lambda error, test="lib/a.test.ts": gate.blames_branch(error, test, others)
        self.assertTrue(blamed("FileNotFoundError: [Errno 2] No such file or directory: 'factory/bin/newtool'"))
        self.assertTrue(blamed("ImportError: cannot import name 'x' from 'helper' (factory/bin/helper.py)"))
        self.assertTrue(blamed("ModuleNotFoundError: No module named 'helper'"))
        self.assertTrue(blamed("ModuleNotFoundError: No module named 'factory.bin.helper'"))
        self.assertTrue(blamed("Cannot find module '../new' imported from lib/x/a.test.ts", "lib/x/a.test.ts"))
        self.assertTrue(blamed('Failed to resolve import "@/lib/batch/format" from "app/a.test.ts"'))
        self.assertTrue(blamed("Cannot find module '/lib/batch/format' imported from app/a.test.tsx"))
        self.assertFalse(blamed("ModuleNotFoundError: No module named 'requests'"))
        self.assertFalse(blamed("Cannot find package 'left-pad' imported from lib/a.test.ts"))
        self.assertFalse(blamed("SyntaxError: invalid syntax"))

    def test_waiver_rows(self):
        build = waivers(("`lib/a.test.ts`", "imports a module the base lacks"), ("e2e/b.spec.ts", ""),
                        ("lib/other.test.ts", "not checked"))
        self.assertEqual(gate.waiver_rows(build, ["lib/a.test.ts", "e2e/b.spec.ts"]),
                         ({"lib/a.test.ts": "imports a module the base lacks"},
                          ["e2e/b.spec.ts: waiver has no reason"]))
        self.assertEqual(gate.waiver_rows("STATUS: READY\n", ["lib/a.test.ts"]), ({}, []))
        self.assertEqual(gate.waiver_rows(None, ["lib/a.test.ts"]), ({}, []))

    def test_node_modules_links_packages_and_repoints_workspaces(self):
        with tempfile.TemporaryDirectory() as d:
            worktree, base = Path(d) / "wt", Path(d) / "base"
            modules = worktree / "node_modules"
            for path in ("vitest", "@types/node", ".bin", ".vite/vitest", "packages/brew-calc/src"):
                (modules / path if not path.startswith("packages") else worktree / path).mkdir(parents=True)
            (modules / "@krausenbrew").mkdir()
            (modules / "@krausenbrew" / "brew-calc").symlink_to("../../packages/brew-calc")
            (modules / "linked").symlink_to(modules / "vitest")
            (base / "packages" / "brew-calc").mkdir(parents=True)
            gate.link_node_modules(worktree, base)
            real = Path(os.path.realpath(worktree))
            out = base / "node_modules"
            self.assertFalse(out.is_symlink())
            self.assertEqual(sorted(p.name for p in out.iterdir()),
                             [".bin", "@krausenbrew", "@types", "linked", "vitest"])
            self.assertEqual(os.readlink(out / "vitest"), str(real / "node_modules" / "vitest"))
            self.assertEqual(os.readlink(out / ".bin"), str(real / "node_modules" / ".bin"))
            self.assertFalse((out / "@types").is_symlink())
            self.assertEqual(os.readlink(out / "@types" / "node"), str(real / "node_modules" / "@types" / "node"))
            self.assertEqual(os.readlink(out / "@krausenbrew" / "brew-calc"), str(base / "packages" / "brew-calc"))
            self.assertEqual(os.readlink(out / "linked"), str(real / "node_modules" / "linked"))
            self.assertEqual(sorted(p.name for p in modules.iterdir()),
                             [".bin", ".vite", "@krausenbrew", "@types", "linked", "vitest"])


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

    def repo(self, d, files=None):
        SizeTest().branch(d, files or {"seed.txt": "seed\n"})
        sh(d, "git", "update-ref", "refs/remotes/origin/main", "HEAD")

    def commit(self, d, files=(), remove=(), email=None, rename=None):
        for name, text in dict(files).items():
            Path(d, name).parent.mkdir(parents=True, exist_ok=True)
            Path(d, name).write_text(text)
        if rename:
            Path(d, rename[1]).parent.mkdir(parents=True, exist_ok=True)
            sh(d, "git", "mv", *rename)
        for name in remove:
            sh(d, "git", "rm", "-q", name)
        sh(d, "git", "add", "-A")
        sh(d, "git", "-c", f"user.email={email or 't@example.com'}", "commit", "-qm", "c")

    def test_added_verify_file_is_reported(self):
        with tempfile.TemporaryDirectory() as d:
            self.repo(d)
            self.commit(d, {"e2e/verify/x.spec.ts": "a\n"})
            self.assertEqual(gate.protected_changes(d), ["A e2e/verify/x.spec.ts"])

    def test_modified_and_deleted_verify_files_are_reported(self):
        with tempfile.TemporaryDirectory() as d:
            self.repo(d, {"e2e/verify/a.spec.ts": "a\n", "e2e/verify/b.spec.ts": "b\n"})
            self.commit(d, {"e2e/verify/a.spec.ts": "changed\n"}, remove=["e2e/verify/b.spec.ts"])
            self.assertEqual(gate.protected_changes(d), ["M e2e/verify/a.spec.ts", "D e2e/verify/b.spec.ts"])

    def test_added_then_deleted_verify_file_is_reported(self):
        with tempfile.TemporaryDirectory() as d:
            self.repo(d)
            self.commit(d, {"e2e/verify/x.spec.ts": "a\n"})
            self.commit(d, remove=["e2e/verify/x.spec.ts"])
            self.assertEqual(gate.protected_changes(d), ["A e2e/verify/x.spec.ts", "D e2e/verify/x.spec.ts"])

    def test_rename_into_verify_dir_is_reported(self):
        body = lines(20)
        with tempfile.TemporaryDirectory() as d:
            self.repo(d, {"e2e/old.spec.ts": body, "e2e/verify/in.spec.ts": body + "more\n"})
            self.commit(d, rename=("e2e/old.spec.ts", "e2e/verify/new.spec.ts"))
            self.commit(d, rename=("e2e/verify/in.spec.ts", "e2e/out.spec.ts"))
            self.assertEqual(gate.protected_changes(d), ["R e2e/old.spec.ts -> e2e/verify/new.spec.ts",
                                                         "R e2e/verify/in.spec.ts -> e2e/out.spec.ts"])

    def test_verifier_commit_is_not_reported(self):
        with tempfile.TemporaryDirectory() as d:
            self.repo(d)
            self.commit(d, {"e2e/verify/001-x.spec.ts": "a\n"}, email=gate.VERIFIER_EMAIL)
            self.commit(d, {"e2e/verify/001-x.spec.ts": "b\n"}, email=gate.VERIFIER_EMAIL)
            self.assertEqual(gate.protected_changes(d, "001-x"), [])
            self.assertEqual(gate.protected_changes(d), ["A e2e/verify/001-x.spec.ts", "M e2e/verify/001-x.spec.ts"])

    def test_exemption_is_narrow(self):
        mine = "e2e/verify/001-x.spec.ts"
        cases = {
            "other file": (gate.VERIFIER_EMAIL, {mine: "a\n", "app/page.tsx": "a\n"}, ["A " + mine]),
            "other job": (gate.VERIFIER_EMAIL, {"e2e/verify/002-y.spec.ts": "a\n"}, ["A e2e/verify/002-y.spec.ts"]),
            "builder": ("t@example.com", {mine: "a\n"}, ["A " + mine]),
        }
        for name, (email, files, expected) in cases.items():
            with self.subTest(name), tempfile.TemporaryDirectory() as d:
                self.repo(d)
                self.commit(d, files, email=email)
                self.assertEqual(gate.protected_changes(d, "001-x"), expected)

    def test_merge_commits_are_skipped(self):
        with tempfile.TemporaryDirectory() as d:
            self.repo(d)
            sh(d, "git", "checkout", "-q", "-b", "other")
            self.commit(d, {"e2e/verify/x.spec.ts": "a\n"})
            sh(d, "git", "update-ref", "refs/remotes/origin/main", "HEAD")
            sh(d, "git", "checkout", "-q", "main")
            self.commit(d, {"keep.txt": "mine\n"})
            sh(d, "git", "merge", "-q", "--no-edit", "other")
            self.assertEqual(gate.protected_changes(d), [])


class VerifierAgentTest(unittest.TestCase):
    def frontmatter(self, name):
        text = (HERE.parents[1] / ".claude" / "agents" / name).read_text()
        head, body = text.split("---\n", 2)[1:]
        return dict(line.split(": ", 1) for line in head.splitlines() if ": " in line), body

    def test_agent_file_states_the_contract(self):
        meta, body = self.frontmatter("verifier.md")
        builder, _ = self.frontmatter("builder.md")
        self.assertEqual(meta["name"], "verifier")
        self.assertNotEqual(meta["model"], builder["model"])
        for tool in ("Read", "Grep", "Glob", "Bash", "Write"):
            self.assertIn(tool, meta["tools"])
        for needle in ("spec.md", "preview URL", "e2e/verify/<job-id>.spec.ts", "verify.md", "VERDICT: PASS",
                       "VERDICT: CHANGES", "factory/learning/", gate.VERIFIER_EMAIL):
            self.assertIn(needle, body)
        self.assertIn(gate.VERIFIER_SPEC.format(job_id="<job-id>"), body)
        for forbidden in ("build.md", "diff"):
            self.assertRegex(body, rf"(?i)never[^.]*{forbidden}")


if __name__ == "__main__":
    unittest.main()


class DeclaresEachTest(unittest.TestCase):
    def test_each_titles_are_found(self):
        text = ('describe("s", () => {\n  it.each([0, 10, [1, 2]])("hits %s IBU", (t) => {});\n'
                '  test.each`\n    a\n    ${1}\n  `("returns null for $a", () => {});\n});\n')
        self.assertTrue(gate.declares_test(text, "x.test.ts", "hits %s IBU"))
        self.assertTrue(gate.declares_test(text, "x.test.ts", "returns null for $a"))
        self.assertFalse(gate.declares_test(text, "x.test.ts", "missing %s"))

    def test_pgtap_descriptions_are_found(self):
        text = ("select ok(true, 'owner reads own rows');\n"
                "select throws_ok($$ insert into t values (1) $$, '23514', null,\n  'retry_count above 1 is rejected' );\n"
                "select is(1, 1, 'it''s quoted');\n-- 'commented out'\n")
        sql = "supabase/tests/database/12-x.test.sql"
        self.assertTrue(gate.declares_test(text, sql, "owner reads own rows"))
        self.assertTrue(gate.declares_test(text, sql, "retry_count above 1 is rejected"))
        self.assertTrue(gate.declares_test(text, sql, "it's quoted"))
        self.assertFalse(gate.declares_test(text, sql, "commented out"))
