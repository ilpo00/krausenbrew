# Query plans on a seeded local stack

`EXPLAIN (ANALYZE, BUFFERS)` of the queries behind the recipe, batch and dashboard pages, run on 2026-12-09 against the local Supabase stack (Postgres, Docker, not hosted), as the `authenticated` role with the user's JWT claims set so row-level security applies.

Seeded volume in the whole local database: 3,489 recipes, 2,962 batches, 8,929 readings, across 291 users. The user queried has 301 recipes, 260 batches (185 not finished, 75 finished) and 780 readings: several times a heavy real user, well under the per-user caps (5,000 recipes, 1,000 batches). The recipe and batch bodies are copies of one small real body, so rows are smaller than a long recipe; planner choices, not absolute times, are what to trust.

The queries are the ones in `lib/recipe/repository.ts` and `lib/batch/repository.ts` (what PostgREST runs for the supabase-js calls), written as plain SQL.

## Summary

| query | page | execution | buffers | plan |
|---|---|---|---|---|
| loadRecipe | recipe editor | 0.16 ms | 3 | index scan on `recipe_id_owner_id_key` |
| listRecipes | recipe list | 0.77 ms | 91 | bitmap scan on `recipe_owner_id_idx`, sort of 301 rows |
| loadLatestRecipe | dashboard | 0.14 ms | 88 | same scan, top-N sort |
| loadBatch | batch | 0.03 ms | 3 | index scan on `batch_id_owner_id_key` |
| listReadings | batch | 0.04 ms | 5 | index scan on `reading_batch_idx` |
| listBatchesForRecipe | recipe editor | 0.03 ms | 3 | index scan on `batch_recipe_idx` |
| listRecentBatches | dashboard | 0.72 ms | 233 | bitmap scan on `batch_owner_id_idx`, top-N sort |
| readings for recent batches | dashboard | 0.20 ms | 245 | nested loop into `reading_batch_idx` |
| listFinishedBatches | finished list | 0.32 ms | 230 | bitmap scan on `batch_owner_id_idx`, sort |

## Notes

- Row-level security costs nothing visible: the owner check is a one-off initplan and the primary-key lookups use the `(id, owner_id)` unique index.
- `loadLatestRecipe`, `listRecentBatches`, `listRecentBatches`' readings query and `listFinishedBatches` read every row of the owner (and every body, 230 buffers for 260 batches) and sort in memory, because no index covers `(owner_id, updated_at)` or `(owner_id, brew_date, created_at)`. Cost grows linearly with the user's rows; at the caps it would read a few thousand bodies per dashboard load. Not a problem at today's volumes. Candidate issue only if real users approach the caps.
- No sequential scans on any query.

## Plans

```
### loadRecipe
                                               QUERY PLAN                                               
--------------------------------------------------------------------------------------------------------
 Index Scan using recipe_id_owner_id_key on recipe (actual rows=1 loops=1)
   Index Cond: ((id = '<id>'::uuid) AND (owner_id = (InitPlan 1).col1))
   Filter: (deleted_at IS NULL)
   Buffers: shared hit=3
   InitPlan 1
     ->  Result (actual rows=1 loops=1)
 Planning:
   Buffers: shared hit=64
 Planning Time: 0.913 ms
 Execution Time: 0.157 ms
(10 rows)

### listRecipes
                                   QUERY PLAN                                   
--------------------------------------------------------------------------------
 Sort (actual rows=301 loops=1)
   Sort Key: recipe.updated_at DESC
   Sort Method: quicksort  Memory: 43kB
   Buffers: shared hit=91
   InitPlan 1
     ->  Result (actual rows=1 loops=1)
   ->  Bitmap Heap Scan on recipe (actual rows=301 loops=1)
         Recheck Cond: (owner_id = (InitPlan 1).col1)
         Filter: (deleted_at IS NULL)
         Heap Blocks: exact=86
         Buffers: shared hit=88
         ->  Bitmap Index Scan on recipe_owner_id_idx (actual rows=301 loops=1)
               Index Cond: (owner_id = (InitPlan 1).col1)
               Buffers: shared hit=2
 Planning:
   Buffers: shared hit=19
 Planning Time: 0.155 ms
 Execution Time: 0.771 ms
(18 rows)

### loadLatestRecipe
                                      QUERY PLAN                                      
--------------------------------------------------------------------------------------
 Limit (actual rows=1 loops=1)
   Buffers: shared hit=88
   InitPlan 1
     ->  Result (actual rows=1 loops=1)
   ->  Sort (actual rows=1 loops=1)
         Sort Key: recipe.updated_at DESC
         Sort Method: top-N heapsort  Memory: 29kB
         Buffers: shared hit=88
         ->  Bitmap Heap Scan on recipe (actual rows=301 loops=1)
               Recheck Cond: (owner_id = (InitPlan 1).col1)
               Filter: (deleted_at IS NULL)
               Heap Blocks: exact=86
               Buffers: shared hit=88
               ->  Bitmap Index Scan on recipe_owner_id_idx (actual rows=301 loops=1)
                     Index Cond: (owner_id = (InitPlan 1).col1)
                     Buffers: shared hit=2
 Planning Time: 0.060 ms
 Execution Time: 0.142 ms
(18 rows)

### loadBatch
                                               QUERY PLAN                                               
--------------------------------------------------------------------------------------------------------
 Index Scan using batch_id_owner_id_key on batch (actual rows=1 loops=1)
   Index Cond: ((id = '<id>'::uuid) AND (owner_id = (InitPlan 1).col1))
   Filter: (deleted_at IS NULL)
   Buffers: shared hit=3
   InitPlan 1
     ->  Result (actual rows=1 loops=1)
 Planning:
   Buffers: shared hit=9
 Planning Time: 0.096 ms
 Execution Time: 0.026 ms
(10 rows)

### listReadings
                                                  QUERY PLAN                                                  
--------------------------------------------------------------------------------------------------------------
 Index Scan using reading_batch_idx on reading (actual rows=3 loops=1)
   Index Cond: ((batch_id = '<id>'::uuid) AND (owner_id = (InitPlan 1).col1))
   Buffers: shared hit=5
   InitPlan 1
     ->  Result (actual rows=1 loops=1)
 Planning:
   Buffers: shared hit=23
 Planning Time: 0.108 ms
 Execution Time: 0.043 ms
(9 rows)

### listBatchesForRecipe
                                                     QUERY PLAN                                                      
---------------------------------------------------------------------------------------------------------------------
 Sort (actual rows=1 loops=1)
   Sort Key: batch.created_at DESC
   Sort Method: quicksort  Memory: 25kB
   Buffers: shared hit=3
   InitPlan 1
     ->  Result (actual rows=1 loops=1)
   ->  Index Scan using batch_recipe_idx on batch (actual rows=1 loops=1)
         Index Cond: ((recipe_id = '<id>'::uuid) AND (owner_id = (InitPlan 1).col1))
         Filter: (deleted_at IS NULL)
         Buffers: shared hit=3
 Planning:
   Buffers: shared hit=8
 Planning Time: 0.076 ms
 Execution Time: 0.033 ms
(14 rows)

### listRecentBatches
                                                                               QUERY PLAN                                                                               
------------------------------------------------------------------------------------------------------------------------------------------------------------------------
 Limit (actual rows=3 loops=1)
   Buffers: shared hit=233
   InitPlan 1
     ->  Result (actual rows=1 loops=1)
   ->  Sort (actual rows=3 loops=1)
         Sort Key: batch.brew_date DESC NULLS LAST, batch.created_at DESC
         Sort Method: top-N heapsort  Memory: 31kB
         Buffers: shared hit=233
         ->  Bitmap Heap Scan on batch (actual rows=185 loops=1)
               Recheck Cond: (owner_id = (InitPlan 1).col1)
               Filter: ((deleted_at IS NULL) AND (status <> 'done'::text) AND (((body ->> 'archived'::text) IS NULL) OR ((body ->> 'archived'::text) <> 'true'::text)))
               Rows Removed by Filter: 75
               Heap Blocks: exact=228
               Buffers: shared hit=230
               ->  Bitmap Index Scan on batch_owner_id_idx (actual rows=260 loops=1)
                     Index Cond: (owner_id = (InitPlan 1).col1)
                     Buffers: shared hit=2
 Planning:
   Buffers: shared hit=11
 Planning Time: 0.048 ms
 Execution Time: 0.723 ms
(21 rows)

### dashboard readings for recent batches
                                           QUERY PLAN                                            
-------------------------------------------------------------------------------------------------
 Nested Loop (actual rows=9 loops=1)
   Buffers: shared hit=245
   InitPlan 1
     ->  Result (actual rows=1 loops=1)
   ->  HashAggregate (actual rows=3 loops=1)
         Group Key: batch.id
         Batches: 1  Memory Usage: 24kB
         Buffers: shared hit=230
         ->  Limit (actual rows=3 loops=1)
               Buffers: shared hit=230
               InitPlan 2
                 ->  Result (actual rows=1 loops=1)
               ->  Sort (actual rows=3 loops=1)
                     Sort Key: batch.brew_date DESC NULLS LAST, batch.created_at DESC
                     Sort Method: top-N heapsort  Memory: 25kB
                     Buffers: shared hit=230
                     ->  Bitmap Heap Scan on batch (actual rows=185 loops=1)
                           Recheck Cond: (owner_id = (InitPlan 2).col1)
                           Filter: ((deleted_at IS NULL) AND (status <> 'done'::text))
                           Rows Removed by Filter: 75
                           Heap Blocks: exact=228
                           Buffers: shared hit=230
                           ->  Bitmap Index Scan on batch_owner_id_idx (actual rows=260 loops=1)
                                 Index Cond: (owner_id = (InitPlan 2).col1)
                                 Buffers: shared hit=2
   ->  Index Scan using reading_batch_idx on reading (actual rows=3 loops=3)
         Index Cond: ((batch_id = batch.id) AND (owner_id = (InitPlan 1).col1))
         Filter: (gravity_sg IS NOT NULL)
         Buffers: shared hit=15
 Planning:
   Buffers: shared hit=116
 Planning Time: 0.302 ms
 Execution Time: 0.201 ms
(33 rows)

### listFinishedBatches
                                                                              QUERY PLAN                                                                               
-----------------------------------------------------------------------------------------------------------------------------------------------------------------------
 Limit (actual rows=75 loops=1)
   Buffers: shared hit=230
   InitPlan 1
     ->  Result (actual rows=1 loops=1)
   ->  Sort (actual rows=75 loops=1)
         Sort Key: batch.brew_date DESC NULLS LAST, batch.created_at DESC
         Sort Method: quicksort  Memory: 175kB
         Buffers: shared hit=230
         ->  Bitmap Heap Scan on batch (actual rows=75 loops=1)
               Recheck Cond: (owner_id = (InitPlan 1).col1)
               Filter: ((deleted_at IS NULL) AND (status = 'done'::text) AND (((body ->> 'archived'::text) IS NULL) OR ((body ->> 'archived'::text) <> 'true'::text)))
               Rows Removed by Filter: 185
               Heap Blocks: exact=228
               Buffers: shared hit=230
               ->  Bitmap Index Scan on batch_owner_id_idx (actual rows=260 loops=1)
                     Index Cond: (owner_id = (InitPlan 1).col1)
                     Buffers: shared hit=2
 Planning Time: 0.058 ms
 Execution Time: 0.319 ms
(19 rows)

```
