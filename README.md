# Shuttle Trace

Start a local server with `python3 -m http.server 8000 --bind 127.0.0.1` from this directory and open port 8000. Run the mechanics tests with `node --test`.

Turn the handwheel through all five phases at each hole. The feed button moves the coupon only after the needle clears. Set the brake and shuttle at the start of a hole. A shuttle running through the open loop locks the two original lines. The section and hole record show the lock depth, clearance band and actual spool use.

The six-hole teaching coupon can be completed with one brake change. A later change conserves upper thread. An earlier change seats the lock at D farther from the edge of its band. The raised-band and thin-stock coupons expose different limits. A captured lock, its placement in the material and the issue limits are checked for each actual coupon.

Issue a finished coupon to download its section PNG, stitch CSV and replayable receipt. In the independent check, enter a measured hole depth and both original reel IDs. Save or export the bench to preserve the current needle phase and the issued coupons.

## Face-interlining rework bench

`src/rework.mjs` plans and verifies a rework that adds a thin face interlining to one hole of an already signed coupon without piercing a new hole or paying out fresh thread. A continuous run of existing holes is loosened; the two original lines are nudged along those original holes and the locks are re-seated in quarter-mm steps. Moving a lock 1 mm deeper takes 2 mm of upper thread from neighbouring holes along the original line and returns 2 mm of lower thread.

Rules enforced on every plan:

- only the interior seams of one loosened segment carry thread; the two segment ends and every unloosened or unknotted hole pass no thread across their outer seam;
- each adjacent seam moves each line by at most the order's per-seam cap, checked seam by seam from each line's original position, never from an aggregate;
- every re-seated lock stays inside its clearance band — a face interlining raises only the named hole's lower floor, all other holes keep their real-material bands;
- the combined two-line length at each hole and the net use of both reels are preserved;
- a missed-loop surface trace cannot be issued and is rejected as a rework base.

`planRework(packet, order)` returns the holes to borrow from, the opened segment, the direction and millimetres each line moves on every seam, and, when the cap makes a job impossible, the specific blocking seams rather than a total that only looks sufficient on paper. Only `reworkReceipt` / `verifyRework` (a replayable, re-checked record) counts as a finished rework; a calculation-only plan is never accepted. Run `node scripts/d_interlining_orders.mjs` for the D-hole work orders, and `node --test` for the mechanics and rework suites. Re-running an old signed coupon with a different target hole, protected segment or per-seam cap produces an independent new record; old and reworked pieces are always checked against their own material and real records.
