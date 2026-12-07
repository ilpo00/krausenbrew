import importlib.machinery
import importlib.util
import unittest
from pathlib import Path

HERE = Path(__file__).resolve().parent
loader = importlib.machinery.SourceFileLoader("job", str(HERE / "job"))
spec = importlib.util.spec_from_loader("job", loader)
job = importlib.util.module_from_spec(spec)
loader.exec_module(job)


class ReviewLaterTest(unittest.TestCase):
    def test_refuses_a_branch_that_only_changes_review_later(self):
        self.assertTrue(job.only_review_later(["docs/review-later.md"]))

    def test_allows_review_later_with_other_changes(self):
        self.assertFalse(job.only_review_later(["docs/review-later.md", "lib/a.ts"]))
        self.assertFalse(job.only_review_later(["lib/a.ts"]))


if __name__ == "__main__":
    unittest.main()
