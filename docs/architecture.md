# Architecture

This repository contains the platform-independent Dart tournament application.

## Components

- Traefik handles external routing.
- Frontend is the admin interface.
- Client is a separate mobile web service at `/client`.
- Backend contains business logic and database access.
- Broadcasting renders the tournament display for large screens.
- PostgreSQL stores tournament data.

## Communication

Frontend, Client and Broadcasting call the backend through Traefik.
The backend alone has access to PostgreSQL.

The admin configures the board count per tournament under Clients. Before a
tournament starts, a count cannot be reduced past an occupied or reserved
board. New tournaments start with one board; existing board counts are preserved.

Clients register automatically against the active tournament. The backend
stores a hash of the 24-hour HttpOnly token and assigns the lowest available
board transactionally. A heartbeat every 15 seconds keeps the assignment
reserved by default for fifteen minutes; after five minutes without a heartbeat the admin
view shows it as in timeout. Both values are configurable in whole minutes,
with board release later than the timeout indicator and at most 24 hours.
The indicator changes immediately; the reservation duration applies on the
next heartbeat or registration.
Disconnecting an idle client immediately revokes
its token and releases its board; disconnecting a client with an active game
is blocked. A client that loses its assignment can request a new one
explicitly. Expired assignments are released even if a game is in progress;
the game remains on its board for the next assigned client. Each successful
heartbeat renews both the server token expiry and its cookie.

At tournament start, known matches are assigned round-robin by match number
across the configured boards. While a tournament is running, scheduled matches
are rebalanced when the board count or active client set changes. Timed-out
idle clients are removed before online idle clients when reducing the board
count. In-progress matches stay on their assigned board; a reduction is
rejected if it would leave fewer boards than active games. Clients retrieve
only their own board's matches through the authenticated client API. While a
game is in progress, other games on that board cannot be opened until it is
completed.
The client API also returns the total number of planned tournament matches,
including future brackets, so match numbers use the same zero-padding as the
admin schedule. Confirmed client results are persisted in the tournament
results and refreshed in the open admin schedule without replacing its dialog.
Running matches show sets or legs from the latest client game snapshot; once
completed, the persisted result is authoritative, including admin corrections.

An assigned client can register individual players or form teams until the
tournament starts. The backend checks the assignment and tournament status
within the registration transaction. Existing individual entries can be
merged into a team; only the admin interface can change team names. A
tournament is limited to 256 entries, enforced under the tournament lock.
The registration screen refreshes its participant choices and entry overview
every five seconds without resetting in-progress input. Already registered
individuals are excluded from the participant choice but remain selectable as
team partners. The admin participant view
also refreshes while open. The header counts online clients of the active
tournament, excluding offline reservations.

Broadcasting displays the client-active tournament, even after the admin
browser closes. It polls the backend for changes and uses the configured slide
duration, which defaults to ten seconds. Before the tournament starts, opening
the draw step permanently switches that tournament's display from welcome to
draw; after the start, enabled slides rotate in the admin's listed order.
Changes to slide selection take effect at the next rotation. Large lists,
groups and brackets are split across slides; an empty selection shows a blank
screen. Highscores and final qualification are not yet available.
The footer remains visible between slides and displays the broadcasting
package version.

The display sends a heartbeat to the broadcasting service every five seconds;
the admin status is active while at least one display has a recent heartbeat.
The service drops a display after twenty seconds without one. The display uses
the frontend's wordmark and board watermark via the same Traefik origin.
Group standings use the saved group ranking criteria and confirmed match
results. The group slide remains visible after the group phase until the first
final-round or Lucky Losers match starts; qualification tie-breaks do not
hide it. A qualification place that is tied at the cutoff is not highlighted
until the tie is resolved; missing averages do not break ties. Final and Lucky
Losers brackets are shown only after all group matches are complete. The
backend advances later phases and exposes resolved future participants as a
read-only preview. Until a phase is created, its bracket still shows seeded
placeholders. The next-matches list contains scheduled matches and fully
resolved future pairings, but not active or completed matches. Future pairings
have no board assignment until their phase is created.

The client image includes copies of the frontend branding, watermark and avatar
assets so it can serve its own interface. Keep these copies synchronized when
updating the corresponding files in `frontend/public`.
