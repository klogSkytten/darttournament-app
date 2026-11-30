const connection = document.getElementById('connection');
const heading = document.getElementById('heading');
const message = document.getElementById('message');

async function updateTournament() {
  try {
    const response = await fetch('/api/client/tournament', { cache: 'no-store' });
    if (!response.ok) throw new Error(`HTTP ${response.status}`);
    const result = await response.json();
    if (!result.ok) throw new Error(result.message || 'Ungültige Antwort');

    connection.textContent = 'Verbunden';
    if (!result.data) {
      heading.textContent = 'Aktuell ist kein Turnier aktiv.';
      message.textContent = 'Warte, bis ein Turnier im Admin-Frontend geöffnet wird.';
    } else {
      heading.textContent = result.data.name;
      message.textContent = result.data.status === 'running'
        ? 'Das Turnier läuft. Der Spielmodus wird noch eingerichtet.'
        : 'Das Turnier ist geöffnet. Die Client-Registrierung wird noch eingerichtet.';
    }
  } catch (error) {
    connection.textContent = 'Keine Verbindung';
    heading.textContent = 'Verbindung zum Backend fehlgeschlagen.';
    message.textContent = 'Die Verbindung wird automatisch erneut geprüft.';
    console.error('Could not load active tournament:', error);
  } finally {
    window.setTimeout(updateTournament, 2000);
  }
}

updateTournament();
