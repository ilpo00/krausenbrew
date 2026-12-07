import importlib.machinery
import importlib.util
import json
import os
import py_compile
import re
import shutil
import subprocess
import sys
import tempfile
import unittest
from pathlib import Path

HERE = Path(__file__).resolve().parent
loader = importlib.machinery.SourceFileLoader("proof", str(HERE / "proof"))
spec = importlib.util.spec_from_loader("proof", loader)
proof = importlib.util.module_from_spec(spec)
loader.exec_module(proof)

FIXTURE = HERE / "fixtures" / "proof"
TEMPLATE = HERE.parents[1] / ".github" / "pull_request_template.md"


def fixture(name):
    return (FIXTURE / name).read_text()


def render(**override):
    files = {name: fixture(name) for name in ("checks.md", "checks.log", "spec.md", "build.md", "numstat.txt")}
    files.update(override)
    return proof.render(files["checks.md"], files["checks.log"], files["spec.md"], files["build.md"],
                        files["numstat.txt"])


def bold_headings(text):
    block = text.split("<!-- factory:proof -->", 1)[1].split("<!-- /factory:proof -->", 1)[0]
    return re.findall(r"^\*\*(.+?)\*\*$", block, re.M)


class RenderTest(unittest.TestCase):
    def test_matches_expected_fixture(self):
        self.assertEqual(render(), fixture("expected.md"))

    def test_quotes_the_gate_facts(self):
        out = render()
        for text in ("3f9c2a1b7e4d5c6a8b9f0e1d2c3b4a5968778695", "Port 51234",
                     "`Tests  832 passed | 6 skipped (838)`", "`Tests  22 passed | 1 skipped (23)`",
                     "`17 passed (2.7s)`", "| public/logo.png | - | - |",
                     "| AC2 | factory/bin/test_sample.py::test_skips_one |"):
            self.assertIn(text, out)
        self.assertNotIn("Test Files", out)
        self.assertNotIn("14 skipped", out)

    def test_lists_fail_on_base_with_waiver_reasons(self):
        gate = render().split("**Gate**\n", 1)[1].split("\n\n", 1)[0].splitlines()
        start = gate.index("- Fail on base: 3 test files, 1 failed on base, 1 waived, 1 not run (no runner), "
                           "0 problems")
        self.assertEqual(gate[start + 1:start + 4], [
            "  - lib/sample.test.ts: failed on base (2 failing)",
            "  - factory/bin/test_sample.py: waived: skips every test without Supabase env vars",
            "  - e2e/sample.spec.ts: not run: no runner in the gate for Playwright",
        ])
        self.assertEqual(gate[start - 1], "- Criteria trace: 2 criteria, all traced")

    def test_checks_md_without_fail_on_base_renders_as_before(self):
        checks = fixture("checks.md")
        older = checks.split("\n## Criteria trace\n", 1)[0].replace(
            "- Fail on base: 3 test files, 1 failed on base, 1 waived, 1 not run (no runner), 0 problems\n", "")
        out = render(**{"checks.md": older})
        self.assertNotIn("Fail on base", out)
        fail_on_base = render().split("\n")
        start = fail_on_base.index("- Fail on base: 3 test files, 1 failed on base, 1 waived, 1 not run (no runner), "
                                   "0 problems")
        self.assertEqual(out.split("\n"), fail_on_base[:start] + fail_on_base[start + 4:])

    def test_without_ids_or_test_summaries(self):
        out = render(**{"spec.md": "# S\n\n## Acceptance criteria\n1. one\n", "checks.log": "Port 1\n"})
        self.assertIn("No criteria trace (spec.md has no AC ids)", out)
        self.assertIn("No test summary found in checks.log", out)
        self.assertNotIn("| AC1 |", out)
        self.assertEqual(bold_headings(out), ["Gate", "Changed paths", "Acceptance criteria trace"])


class CliTest(unittest.TestCase):
    def test_exits_2_without_checks_md(self):
        with tempfile.TemporaryDirectory() as d:
            factory = Path(d) / "factory"
            (factory / "bin").mkdir(parents=True)
            (factory / "jobs" / "001-x" / "round-1").mkdir(parents=True)
            shutil.copy(HERE / "proof", factory / "bin" / "proof")
            (factory / "config.json").write_text(json.dumps({"base_branch": "main"}))
            (factory / "jobs" / "001-x" / "job.json").write_text(json.dumps({"worktree": d, "round": 1}))
            res = subprocess.run([sys.executable, str(factory / "bin" / "proof"), "001-x"],
                                 capture_output=True, text=True)
        self.assertEqual(res.returncode, 2)
        self.assertEqual(res.stdout, "")
        self.assertIn("round-1/checks.md", res.stderr)

    def test_is_executable_and_compiles(self):
        self.assertTrue(os.access(HERE / "proof", os.X_OK))
        with tempfile.TemporaryDirectory() as d:
            py_compile.compile(str(HERE / "proof"), cfile=str(Path(d) / "proof.pyc"), doraise=True)


class TemplateTest(unittest.TestCase):
    def test_template_block_has_the_generated_headings(self):
        template = TEMPLATE.read_text()
        self.assertEqual(bold_headings(template), bold_headings(fixture("expected.md")))
        self.assertEqual(bold_headings(template), ["Gate", "Changed paths", "Acceptance criteria trace"])
        for text in ("## Proof", "**What changed**", "**How to verify**"):
            self.assertIn(text, template)


if __name__ == "__main__":
    unittest.main()
