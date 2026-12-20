# Demand change · Main build update

Use **Overview → Run claim demo → Pickups → Demand simulation**.

- **Raise demand:** the existing request goes from 24 to 40. The original owner's 24 remain assigned.
- **Open and claim the second pickup:** the coordinator opens exactly 16 additional blankets. The other volunteer claims it. Totals show 40 assigned and 0 unassigned, but still 0 delivered.
- **Deliver independently:** use the second pickup's delivery action to see 16 delivered, then the original pickup's normal delivery action to see 40 delivered.
- **Verify saved state** issues a new GET. **New sample** intentionally starts a fresh incident.

The route schematic uses dashed lines for proposed or unassigned routes, moving markers for confirmed assignments, and static routes when delivered. Reduced motion keeps the same information. The extension is a real saved simulation of a fictional campus and shelter; it is not inventory tracking, navigation, or no-show recovery.

Both pickups are stored under the same incident ID. The backend controls the one-time demand change, the supplemental pickup, both owners, and both confirmations. Coordinator-only operations use a separate per-sample credential. The original race and its 200/409 behavior are unchanged. The additional paths are included in the SAM template but were not deployed to AWS in this review. Use only the test mode actually shown on screen when recording.
