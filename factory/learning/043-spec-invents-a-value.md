---
source: coordinator-mistake
class: wrong-assumption
area: [spec, recipe]
escape: A spec chose an 80 C whirlpool temperature that the editor cannot change and that shifts IBU; caught before the build
prevention: lesson
why_not_automated: Judging where a default comes from is reading, not a check
status: open
refs: []
---
# A spec that adds a default which changes a computed number is wrong until an existing source gives that value
