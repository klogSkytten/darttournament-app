const connection = document.getElementById('connection');
const heading = document.getElementById('heading');
const message = document.getElementById('message');
const retryButton = document.getElementById('retry');

let tournamentId = null;
let nextHeartbeat = 0;
let assignmentLost = false;
let retryRequested = false;

retryButton.addEventListener('click', () => {
  assignmentLost = false;
  retryRequested = true;
  nextHeartbeat = 0;
  retryButton.hidden = true;
});

async function updateTournament() {
  try {
    const response = await fetch('/api/client/tournament', { cache: 'no-store' });
    if (!response.ok) throw new Error(`HTTP ${response.status}`);
    const result = await response.json();
    if (!result.ok) throw new Error(result.message || 'Ungültige Antwort');
    connection.textContent = 'Verbunden';
    if (!result.data) {
      tournamentId = null;
      assignmentLost = false;
      retryButton.hidden = true;
      heading.textContent = 'Aktuell ist kein Turnier aktiv.';
      message.textContent = 'Warte, bis ein Turnier im Admin-Frontend geöffnet wird.';
    } else {
      if (tournamentId !== result.data.id) {
        tournamentId = result.data.id;
        nextHeartbeat = 0;
        assignmentLost = false;
        retryButton.hidden = true;
      }
      if (!assignmentLost && Date.now() >= nextHeartbeat) {
        const sessionResponse = await fetch('/api/client/session', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ retry: retryRequested })
        });
        const session = await sessionResponse.json();
        retryRequested = false;
        nextHeartbeat = Date.now() + 15000;
        if (!sessionResponse.ok) {
          if (session.code === 'BOARD_ASSIGNMENT_LOST') {
            assignmentLost = true;
            retryButton.hidden = false;
          } else if (session.code !== 'NO_BOARD_AVAILABLE') {
            throw new Error(session.detail || `HTTP ${sessionResponse.status}`);
          }
          heading.textContent = result.data.name;
          message.textContent = session.detail;
        } else if (session.data && session.data.tournament.id === tournamentId) {
          heading.textContent = `${session.data.tournament.name} – Dartboard ${session.data.boardNumber}`;
          message.textContent = session.data.tournament.status === 'running'
            ? 'Das Turnier läuft. Der Spielmodus wird noch eingerichtet.'
            : 'Das Turnier ist geöffnet. Die Teilnehmerregistrierung wird noch eingerichtet.';
        } else {
          nextHeartbeat = 0;
        }
      }
    }
  } catch (error) {
    connection.textContent = 'Keine Verbindung';
    heading.textContent = 'Verbindung zum Backend fehlgeschlagen.';
    message.textContent = 'Die Verbindung wird automatisch erneut geprüft.';
    console.error('Could not update client connection:', error);
    nextHeartbeat = 0;
  } finally {
    window.setTimeout(updateTournament, 2000);
  }
}

updateTournament();
