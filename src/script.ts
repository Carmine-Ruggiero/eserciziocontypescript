const API = 'https://www.thesportsdb.com/api/v1/json/123';

/* ---------- TIPI ---------- */

// Una squadra, con i soli campi che usiamo noi (l'API ne restituisce molti di più)
interface Team {
	idTeam: string;
	strTeam: string;
	strBadge: string | null; // può mancare
	strLeague: string;
	strCountry: string;
}

// Una partita (prossima o passata)
interface SportEvent {
	dateEvent: string; // formato "2026-12-16"
	strEvent: string;
	intHomeScore: string | null; // null se non ancora giocata
	intAwayScore: string | null;
}

// Forma delle risposte dell'API: se non c'è nulla, il campo è null
interface SearchTeamsResponse {
	teams: Team[] | null;
}
interface NextEventsResponse {
	events: SportEvent[] | null;
}
interface LastEventsResponse {
	results: SportEvent[] | null;
}

type Theme = 'light' | 'dark';

/* ---------- HELPER ---------- */

// querySelector può restituire null: qui lo controlliamo una volta sola
// e restituiamo un tipo preciso (HTMLInputElement, HTMLFormElement, ...)
function getElement<T extends HTMLElement>(selector: string): T {
	const node = document.querySelector<T>(selector);
	if (!node) throw new Error(`Elemento non trovato: ${selector}`);
	return node;
}

// Il generic K lega il nome del tag al tipo restituito:
// el('img') -> HTMLImageElement, el('button') -> HTMLButtonElement, ...
function el<K extends keyof HTMLElementTagNameMap>(
	tag: K,
	className = '',
	text = '',
): HTMLElementTagNameMap[K] {
	const node = document.createElement(tag);
	if (className) node.className = className;
	if (text) node.textContent = text;
	return node;
}

async function fetchJson<T>(url: string): Promise<T> {
	const response = await fetch(url);
	if (!response.ok) throw new Error(`Errore HTTP ${response.status}`);
	return (await response.json()) as T;
}

/* ---------- ELEMENTI E STATO ---------- */

const form = getElement<HTMLFormElement>('#searchForm');
const input = getElement<HTMLInputElement>('#searchInput');
const favContainer = getElement<HTMLDivElement>('#favoritesContainer');
const resultsContainer = getElement<HTMLDivElement>('#searchResultsContainer');

const detailsContainer = el('div', 'mt-4');
resultsContainer.after(detailsContainer);

let favorites: Team[] = JSON.parse(localStorage.getItem('favorites') ?? '[]');
let foundTeams: Team[] = [];
let selectedId: string | null = null;

const message = (text: string) => el('p', 'text-body-secondary fst-italic', text);

const isFavorite = (id: string): boolean => favorites.some((f) => f.idTeam === id);

/* ---------- RICERCA ---------- */

form.addEventListener('submit', async (e) => {
	e.preventDefault();
	const team = input.value.trim();
	if (!team) return;

	resultsContainer.textContent = 'Ricerca in corso…';
	detailsContainer.replaceChildren();

	try {
		const data = await fetchJson<SearchTeamsResponse>(
			`${API}/searchteams.php?t=${encodeURIComponent(team)}`,
		);

		if (!data.teams) {
			foundTeams = [];
			resultsContainer.textContent = `Nessuna squadra trovata per “${team}”.`;
			return;
		}

		foundTeams = data.teams;
		selectedId = foundTeams[0].idTeam;
		showFoundTeams();
		showFavorites();
		loadEvents(foundTeams[0].idTeam, foundTeams[0].strTeam, false);
	} catch (error) {
		console.error(error);
		resultsContainer.textContent = 'Errore nel caricamento dei dati. Riprova.';
	}
});

/* ---------- EVENTI ---------- */

async function loadEvents(idTeam: string, name: string, scroll: boolean): Promise<void> {
	detailsContainer.textContent = 'Carico partite e risultati…';
	if (scroll) detailsContainer.scrollIntoView({ behavior: 'smooth', block: 'start' });

	try {
		const [next, last] = await Promise.all([
			fetchJson<NextEventsResponse>(`${API}/eventsnext.php?id=${idTeam}`),
			fetchJson<LastEventsResponse>(`${API}/eventslast.php?id=${idTeam}`),
		]);

		// Se nel frattempo l'utente ha scelto un'altra squadra, ignoro questa risposta
		if (idTeam !== selectedId) return;

		detailsContainer.replaceChildren(buildDetails(name, next.events, last.results));
	} catch (error) {
		console.error(error);
		detailsContainer.textContent = 'Errore nel caricamento degli eventi.';
	}
}

function buildDetails(
	name: string,
	nextEvents: SportEvent[] | null,
	lastResults: SportEvent[] | null,
): HTMLDivElement {
	const card = el('div', 'card details-card');
	const body = el('div', 'card-body p-4');

	body.append(
		el('h3', 'h4 details-title', name),
		el('h4', 'section-title', 'Prossimi eventi'),
		eventList(nextEvents, false, 'Nessun evento in programma'),
		el('h4', 'section-title', 'Ultimi risultati'),
		eventList(lastResults, true, 'Nessun risultato disponibile'),
	);

	card.append(body);
	return card;
}

function eventList(
	events: SportEvent[] | null,
	withScore: boolean,
	emptyText: string,
): HTMLParagraphElement | HTMLUListElement {
	if (!events) return message(emptyText);

	const ul = el('ul', 'event-list');

	events.forEach((ev) => {
		const [y, m, d] = ev.dateEvent.split('-');
		const li = el('li', 'event-item d-flex justify-content-between align-items-center');

		const info = el('div');
		info.append(
			el('div', 'event-date', `${d}/${m}/${y}`),
			el('div', 'fw-semibold', ev.strEvent),
		);
		li.append(info);

		if (withScore && ev.intHomeScore !== null) {
			li.append(el('span', 'badge score-badge', `${ev.intHomeScore} – ${ev.intAwayScore}`));
		}

		ul.append(li);
	});

	return ul;
}

/* ---------- CARD E GRIGLIE ---------- */

function teamCard(team: Team): HTMLDivElement {
	const fav = isFavorite(team.idTeam);

	const col = el('div', 'col');
	const card = el(
		'div',
		'card team-card h-100 text-center' + (team.idTeam === selectedId ? ' is-selected' : ''),
	);
	card.dataset.open = team.idTeam;
	card.dataset.name = team.strTeam;

	const body = el('div', 'card-body');

	// Può essere un <img> oppure un <div>: li accomuniamo come HTMLElement
	let badge: HTMLElement;
	if (team.strBadge) {
		const img = el('img', 'team-badge mx-auto mb-3');
		img.src = `${team.strBadge}/small`;
		img.alt = team.strTeam;
		badge = img;
	} else {
		badge = el('div', 'team-badge team-badge--empty mx-auto mb-3', '⚽');
	}

	const button = el(
		'button',
		fav ? 'btn btn-sm btn-fav-remove w-100' : 'btn btn-sm btn-fav-add w-100',
		fav ? 'Rimuovi' : 'Aggiungi ai preferiti',
	);
	button.type = 'button';
	if (fav) button.dataset.remove = team.idTeam;
	else button.dataset.add = team.idTeam;

	body.append(
		badge,
		el('h3', 'h6 fw-bold mb-1', team.strTeam),
		el('p', 'team-meta mb-0', team.strLeague),
		el('p', 'team-meta mb-3', team.strCountry),
		button,
	);

	card.append(body);
	col.append(card);
	return col;
}

function grid(teams: Team[]): HTMLDivElement {
	const row = el('div', 'row row-cols-1 row-cols-sm-2 row-cols-lg-3 row-cols-xl-4 g-3');
	row.append(...teams.map(teamCard));
	return row;
}

function showFoundTeams(): void {
	resultsContainer.replaceChildren(grid(foundTeams));
}

function showFavorites(): void {
	if (favorites.length === 0) {
		favContainer.replaceChildren(
			message('Non hai ancora salvato nessuna squadra. Cercane una qui sopra e aggiungila ai preferiti.'),
		);
		return;
	}
	favContainer.replaceChildren(grid(favorites));
}

function saveFavorites(): void {
	localStorage.setItem('favorites', JSON.stringify(favorites));
}

/* ---------- CLICK (event delegation) ---------- */

document.addEventListener('click', (e) => {
	// e.target è un EventTarget generico: lo trattiamo come elemento HTML
	const target = e.target as HTMLElement;

	const addBtn = target.closest<HTMLElement>('[data-add]');
	if (addBtn) {
		const team = foundTeams.find((t) => t.idTeam === addBtn.dataset.add);
		if (team && !isFavorite(team.idTeam)) {
			favorites.push({
				idTeam: team.idTeam,
				strTeam: team.strTeam,
				strBadge: team.strBadge,
				strLeague: team.strLeague,
				strCountry: team.strCountry,
			});
			saveFavorites();
		}
		showFavorites();
		showFoundTeams();
		return;
	}

	const removeBtn = target.closest<HTMLElement>('[data-remove]');
	if (removeBtn) {
		favorites = favorites.filter((f) => f.idTeam !== removeBtn.dataset.remove);
		saveFavorites();
		showFavorites();
		if (foundTeams.length) showFoundTeams();
		return;
	}

	const card = target.closest<HTMLElement>('[data-open]');
	if (card && card.dataset.open) {
		selectedId = card.dataset.open;
		showFavorites();
		if (foundTeams.length) showFoundTeams();
		loadEvents(selectedId, card.dataset.name ?? '', true);
	}
});

/* ---------- TEMA ---------- */

const themeToggle = getElement<HTMLButtonElement>('#themeToggle');
const themeIcon = getElement<HTMLElement>('#themeIcon');

function applyTheme(theme: Theme): void {
	document.documentElement.setAttribute('data-bs-theme', theme);
	themeIcon.className = theme === 'dark' ? 'bi bi-sun-fill' : 'bi bi-moon-stars-fill';
}

applyTheme(localStorage.getItem('theme') === 'dark' ? 'dark' : 'light');

themeToggle.addEventListener('click', () => {
	const next: Theme = document.documentElement.getAttribute('data-bs-theme') === 'dark' ? 'light' : 'dark';
	applyTheme(next);
	localStorage.setItem('theme', next);
});

/* ---------- AVVIO ---------- */

showFavorites();
