import importlib.machinery
import importlib.util
import unittest
from pathlib import Path
from unittest import mock

HERE = Path(__file__).resolve().parent
loader = importlib.machinery.SourceFileLoader("ci_minutes", str(HERE / "ci-minutes"))
spec = importlib.util.spec_from_loader("ci_minutes", loader)
ci_minutes = importlib.util.module_from_spec(spec)
loader.exec_module(ci_minutes)

RUNS = [
    {"workflowName": "CI", "event": "pull_request", "jobs": [
        {"name": "checks", "startedAt": "2026-12-06T10:00:00Z", "completedAt": "2026-12-06T10:01:01Z"},
    ]},
    {"workflowName": "CI", "event": "push", "jobs": [
        {"name": "checks", "startedAt": "2026-12-06T11:00:00Z", "completedAt": "2026-12-06T11:00:30Z"},
        {"name": "supabase", "startedAt": "2026-12-06T11:00:00Z", "completedAt": None},
        {"name": "skipped", "startedAt": "2026-12-06T11:00:00Z", "completedAt": "0001-01-01T00:00:00Z"},
    ]},
]


class AggregateTest(unittest.TestCase):
    def test_rounds_each_job_up_to_a_minute(self):
        agg = ci_minutes.aggregate(RUNS)
        self.assertEqual(agg["minutes"], 3)
        self.assertEqual(agg["runs"], 2)
        self.assertEqual(agg["events"], {"pull_request": 1, "push": 1})
        self.assertEqual(agg["jobs"][("CI", "checks")], {"runs": 2, "minutes": 3})
        self.assertEqual(agg["jobs"][("CI", "supabase")], {"runs": 1, "minutes": 0})
        self.assertEqual(agg["jobs"][("CI", "skipped")], {"runs": 1, "minutes": 0})

    def test_gh_failure_exits_non_zero(self):
        with mock.patch.object(ci_minutes.subprocess, "run", side_effect=FileNotFoundError("gh")):
            with self.assertRaises(SystemExit) as ctx:
                ci_minutes.gh_json("run", "list")
        self.assertEqual(ctx.exception.code, 1)


if __name__ == "__main__":
    unittest.main()
