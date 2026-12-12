# Payout architecture
- Salary and Completed Services share `payoutCarryForward` eligibility: unclaimed completed commission tickets from the carry-forward start date onward remain eligible, and paid ticket corrections stay in the recorded payout cutoff, so missed work cannot disappear or be paid twice.
- `salary_disbursements.service_allocations` records ticket membership; never infer payment solely from completion-date overlap. Legacy membership is a one-time snapshot of existing positive allocations.
- Save salary through `save_salary_payout`, which validates live allocations and atomically saves ticket claims and one linked expense under a transaction lock; edits overwrite that expense.
- Completed-ticket, allocation, and payout-history reads paginate with stable ordering so the API row cap cannot hide carry-forward work.

# CSV exports
- Every "Download CSV" button builds its file through `csvExport` (cell escaping, UTF-8 BOM, blob download) and exports the rows currently on screen, so downloads stay readable in Excel and match what the user sees.

# Request-driven parts progress
- `part_request_ticket_flags` and request-sync/service-guard triggers aggregate every addition request, ignore returns, keep Received waiting until approval, and do not pause closed tickets. `requestedPart` tests mirror this rule; manual service writes cannot override managed flags.
