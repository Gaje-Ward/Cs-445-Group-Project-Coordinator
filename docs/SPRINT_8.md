# Sprint 8: Weekly check-ins

Sprint 8 implements MVP-08. Open a project and choose Check-ins beside Overview and Ideas. Members can report progress and describe blockers or requests for help. Entries are visible to current teammates.

## Weekly entries

Each member has one entry per project per week. Weeks run Monday–Sunday in APP_TIME_ZONE, defaulting to Central Time. The server calculates the current week from that calendar, rather than the browser's clock. The stored week is a calendar date without a time-of-day conversion.

Progress is required. Blockers and help requests are optional; each field allows up to 2,000 characters of plain text. Whitespace is trimmed, line breaks are preserved, and HTML is displayed as text. The interface keeps entered work when a request fails or another saved version causes a conflict.

Members can update their own current-week entry. Owners cannot rewrite another member's report. Previous weeks remain visible as history and cannot be edited through the application. A draft from an earlier week is rejected rather than silently saved into the new week. Concurrent first submissions cannot create duplicates, and version checks prevent stale saves from overwriting newer text.

## Access and retention

Every read and save checks active project membership. Site administrator status does not bypass this rule. Removing a teammate or disabling their account blocks later requests while keeping shared history. Rejoining during the same week restores access to the member's existing entry rather than creating another one.

Permanently deleting an account preserves its reports under “Former user.” Deleting a project removes its check-ins. Their text is not copied into deletion history.

History shows 25 entries per page, newest week first. The caller's current-week entry is loaded separately so it remains available in the form while browsing older entries. Switching project tabs keeps the draft mounted. Refresh to see another teammate's updates.

## Storage and verification

The additive add_weekly_check_ins migration creates CheckIn with a unique project/author/week constraint, Monday-date validation, and a non-negative version. Apply migrations with npm.cmd run db:deploy. Existing accounts and shared work are preserved; no new dependencies are required.

All 151 unit/UI tests and 80 PostgreSQL tests passed. New checks cover week boundaries, daylight-saving changes, input limits, concurrent submissions, stale versions, project isolation, history pagination, and author/project deletion. The production build and HTTP checks passed, including the existing project, discussion, voting, file, and administrator flows. Type and lint checks passed.

Local visual and keyboard review of Check-ins remain pending. There are no automatic reminders, missing-submission scores, or project-health calculations in this increment. Deployment, dependency maintenance, and final browser verification remain separate work.
