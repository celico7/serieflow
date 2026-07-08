import {
  CalendarDays,
  Check,
  ChevronDown,
  Clock3,
  Compass,
  FileUp,
  History,
  Library,
  ListFilter,
  Loader2,
  MessageSquare,
  PlayCircle,
  Plus,
  Search,
  ShieldCheck,
  Smartphone,
  Star,
  Tv2,
  UserRound,
  X,
} from "lucide-react";
import type { Session } from "@supabase/supabase-js";
import { useEffect, useLayoutEffect, useMemo, useRef, useState, type FormEvent, type ReactNode } from "react";
import {
  availableEpisodeCount,
  displayStatus,
  flatEpisodes,
  futureEpisodeCount,
  isCalendarEligible,
  isDormant,
  isEpisodeFuture,
  latestWatchedAt,
  nextEpisodeForShow,
  progressPercent,
  watchedProgressCount,
} from "./domain/tracking";
import type { Episode, ManualStatus, Season, Show, WatchProvider } from "./domain/types";
import { supabase } from "./lib/supabase";

type View = "home" | "library" | "calendar" | "history" | "lists" | "profile";
type DetailTab = "overview" | "episodes";
type StatusFilter = "all" | "favorites" | "dormant" | "À voir" | "En cours" | "À jour" | "Terminée" | "En pause" | "Abandonnée";
type DiscoverState = "idle" | "loading" | "ready" | "empty" | "error";
type AuthMode = "login" | "signup";
type SyncState = "idle" | "loading" | "saving" | "saved" | "error";

interface TmdbSearchResult {
  id: number;
  name?: string;
  original_name?: string;
  overview?: string;
  poster_path?: string;
  backdrop_path?: string;
  first_air_date?: string;
  vote_average?: number;
}

interface TmdbShowDetail extends TmdbSearchResult {
  genres?: Array<{ name: string }>;
  status?: string;
  episode_run_time?: number[];
  seasons?: Array<{ season_number: number; name?: string; episode_count?: number }>;
  credits?: {
    cast?: Array<{ name?: string; character?: string; profile_path?: string; order?: number }>;
  };
  "watch/providers"?: {
    results?: Record<
      string,
      {
        link?: string;
        flatrate?: TmdbProvider[];
        free?: TmdbProvider[];
        ads?: TmdbProvider[];
        rent?: TmdbProvider[];
        buy?: TmdbProvider[];
      }
    >;
  };
}

interface TmdbProvider {
  provider_name?: string;
  logo_path?: string;
  display_priority?: number;
}

interface TmdbSeasonDetail {
  season_number?: number;
  name?: string;
  episodes?: Array<{
    id?: number;
    episode_number?: number;
    name?: string;
    overview?: string;
    air_date?: string;
    runtime?: number;
  }>;
}

interface UserLibraryRow {
  show_id: string;
  show_data: Show;
  updated_at?: string;
}

const navItems: Array<{ view: View; label: string; icon: ReactNode }> = [
  { view: "home", label: "Accueil", icon: <Compass size={18} /> },
  { view: "library", label: "Bibliothèque", icon: <Library size={18} /> },
  { view: "calendar", label: "Calendrier", icon: <CalendarDays size={18} /> },
  { view: "history", label: "Historique", icon: <History size={18} /> },
  { view: "lists", label: "Listes", icon: <ListFilter size={18} /> },
  { view: "profile", label: "Profil", icon: <UserRound size={18} /> },
];

const statusFilters: Array<{ value: StatusFilter; label: string }> = [
  { value: "all", label: "Toutes" },
  { value: "favorites", label: "Favorites" },
  { value: "dormant", label: "Dormantes" },
  { value: "En cours", label: "En cours" },
  { value: "À jour", label: "À jour" },
  { value: "Terminée", label: "Terminées" },
  { value: "À voir", label: "À voir" },
  { value: "En pause", label: "En pause" },
  { value: "Abandonnée", label: "Abandonnées" },
];

const manualStatuses: Array<{ value: ManualStatus; label: string }> = [
  { value: "", label: "Auto" },
  { value: "À voir", label: "À voir" },
  { value: "En pause", label: "En pause" },
  { value: "Abandonnée", label: "Abandonnée" },
];

export function App() {
  const [shows, setShows] = useState<Show[]>([]);
  const [session, setSession] = useState<Session | null>(null);
  const [authReady, setAuthReady] = useState(false);
  const [authMode, setAuthMode] = useState<AuthMode>("login");
  const [authEmail, setAuthEmail] = useState("");
  const [authPassword, setAuthPassword] = useState("");
  const [authMessage, setAuthMessage] = useState("");
  const [syncState, setSyncState] = useState<SyncState>("idle");
  const [syncMessage, setSyncMessage] = useState("");
  const [importing, setImporting] = useState(false);
  const [activeView, setActiveView] = useState<View>("home");
  const [libraryQuery, setLibraryQuery] = useState("");
  const [discoverQuery, setDiscoverQuery] = useState("");
  const [statusFilter, setStatusFilter] = useState<StatusFilter>("all");
  const [selectedShowId, setSelectedShowId] = useState<string | null>(null);
  const [detailTab, setDetailTab] = useState<DetailTab>("overview");
  const [discoverResults, setDiscoverResults] = useState<TmdbSearchResult[]>([]);
  const [discoverState, setDiscoverState] = useState<DiscoverState>("idle");
  const [discoverMessage, setDiscoverMessage] = useState("");
  const [addingTmdbId, setAddingTmdbId] = useState<number | null>(null);
  const pendingModalScrollTop = useRef<number | null>(null);

  const selectedShow = selectedShowId ? shows.find((show) => show.id === selectedShowId) || null : null;

  const totals = useMemo(() => buildTotals(shows), [shows]);
  const continueShows = useMemo(() => {
    return shows
      .filter((show) => watchedProgressCount(show) > 0 && progressPercent(show) < 100 && !isDormant(show))
      .filter((show) => !["En pause", "Abandonnée"].includes(displayStatus(show)))
      .sort((a, b) => latestWatchedAt(b) - latestWatchedAt(a))
      .slice(0, 10);
  }, [shows]);
  const dormantShows = useMemo(() => shows.filter(isDormant).sort((a, b) => latestWatchedAt(a) - latestWatchedAt(b)), [shows]);
  const upcomingEpisodes = useMemo(() => buildUpcoming(shows), [shows]);
  const recentHistory = useMemo(() => buildHistory(shows), [shows]);
  const listGroups = useMemo(() => buildListGroups(shows), [shows]);
  const filteredLibrary = useMemo(() => {
    const query = normalize(libraryQuery);
    return shows
      .filter((show) => {
        const matchesQuery = !query || normalize([show.title, show.originalTitle, show.genres?.join(" ")].filter(Boolean).join(" ")).includes(query);
        if (!matchesQuery) return false;
        if (statusFilter === "all") return true;
        if (statusFilter === "favorites") return Boolean(show.favorite);
        if (statusFilter === "dormant") return isDormant(show);
        return displayStatus(show) === statusFilter;
      })
      .sort((a, b) => a.title.localeCompare(b.title, "fr"));
  }, [libraryQuery, shows, statusFilter]);

  useEffect(() => {
    if (!supabase) {
      setAuthReady(true);
      return;
    }

    let mounted = true;
    supabase.auth.getSession().then(({ data }) => {
      if (!mounted) return;
      setSession(data.session);
      setAuthReady(true);
    });

    const {
      data: { subscription },
    } = supabase.auth.onAuthStateChange((_event, nextSession) => {
      setSession(nextSession);
      setAuthReady(true);
    });

    return () => {
      mounted = false;
      subscription.unsubscribe();
    };
  }, []);

  useEffect(() => {
    if (!supabase || !session?.user.id) {
      setShows([]);
      return;
    }

    let cancelled = false;
    setSyncState("loading");
    setSyncMessage("Chargement de ta bibliothèque");
    supabase
      .from("user_library_shows")
      .select("show_id, show_data, updated_at")
      .eq("user_id", session.user.id)
      .then(({ data, error }) => {
        if (cancelled) return;
        if (error) {
          setShows([]);
          setSyncState("error");
          setSyncMessage(error.message);
          return;
        }
        const syncedShows = ((data || []) as UserLibraryRow[])
          .map((row) => row.show_data)
          .filter(isValidShow)
          .sort((a, b) => a.title.localeCompare(b.title, "fr"));
        setShows(syncedShows);
        setSyncState("saved");
        setSyncMessage(syncedShows.length ? "Bibliothèque synchronisée" : "Aucune donnée importée pour ce compte");
      });

    return () => {
      cancelled = true;
    };
  }, [session?.user.id]);

  useLayoutEffect(() => {
    if (pendingModalScrollTop.current == null) return;
    const modal = document.querySelector<HTMLElement>(".show-modal");
    if (modal) modal.scrollTop = pendingModalScrollTop.current;
    pendingModalScrollTop.current = null;
  }, [shows]);

  useEffect(() => {
    const query = discoverQuery.trim();
    if (query.length < 2) {
      setDiscoverResults([]);
      setDiscoverState("idle");
      setDiscoverMessage("");
      return;
    }

    let cancelled = false;
    const timer = window.setTimeout(async () => {
      setDiscoverState("loading");
      setDiscoverMessage("");
      try {
        const payload = await tmdbRequest<{ results?: TmdbSearchResult[] }>("/search/tv", {
          query,
          language: "fr-FR",
          include_adult: "false",
        });
        if (cancelled) return;
        if (!Array.isArray(payload.results)) {
          throw new Error("Réponse TMDB inattendue. Vérifie que TMDB_TOKEN est bien dans ton fichier .env local puis redémarre npm run dev.");
        }
        const results = payload.results.filter((result) => result.name || result.original_name).slice(0, 18);
        setDiscoverResults(results);
        setDiscoverState(results.length ? "ready" : "empty");
      } catch (error) {
        if (cancelled) return;
        setDiscoverResults([]);
        setDiscoverState("error");
        setDiscoverMessage(error instanceof Error ? error.message : "Recherche indisponible.");
      }
    }, 350);

    return () => {
      cancelled = true;
      window.clearTimeout(timer);
    };
  }, [discoverQuery]);

  async function handleAuthSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!supabase) return;
    setAuthMessage("");
    setSyncState("loading");
    const credentials = { email: authEmail.trim(), password: authPassword };
    const { data, error } =
      authMode === "login"
        ? await supabase.auth.signInWithPassword(credentials)
        : await supabase.auth.signUp({
            ...credentials,
            options: {
              emailRedirectTo: window.location.origin,
            },
          });

    if (error) {
      setSyncState("error");
      setAuthMessage(error.message);
      return;
    }

    if (authMode === "signup" && !data.session) {
      setSyncState("idle");
      setAuthMessage("Compte créé. Vérifie tes emails pour confirmer l'inscription, puis connecte-toi.");
      return;
    }

    setSyncState("saved");
    setAuthMessage("");
  }

  async function signOut() {
    if (!supabase) return;
    await supabase.auth.signOut();
    setShows([]);
    setSelectedShowId(null);
    setActiveView("home");
  }

  async function persistShow(show: Show) {
    if (!supabase || !session?.user.id) return;
    setSyncState("saving");
    setSyncMessage("Synchronisation en cours");
    const { error } = await supabase.from("user_library_shows").upsert(
      {
        user_id: session.user.id,
        show_id: show.id,
        show_data: show,
        updated_at: new Date().toISOString(),
      },
      { onConflict: "user_id,show_id" },
    );

    if (error) {
      setSyncState("error");
      setSyncMessage(error.message);
      return;
    }
    setSyncState("saved");
    setSyncMessage("Synchronisé");
  }

  async function persistShows(nextShows: Show[]) {
    if (!supabase || !session?.user.id || !nextShows.length) return;
    setSyncState("saving");
    setSyncMessage("Import en cours");
    const now = new Date().toISOString();
    for (let index = 0; index < nextShows.length; index += 25) {
      const chunk = nextShows.slice(index, index + 25).map((show) => ({
        user_id: session.user.id,
        show_id: show.id,
        show_data: show,
        updated_at: now,
      }));
      const { error } = await supabase.from("user_library_shows").upsert(chunk, { onConflict: "user_id,show_id" });
      if (error) throw error;
    }
    setSyncState("saved");
    setSyncMessage(`${nextShows.length.toLocaleString("fr-FR")} séries importées`);
  }

  async function importLibraryFiles(files: File[]) {
    if (!files.length) return;
    setImporting(true);
    setSyncState("saving");
    setSyncMessage(files.length > 1 ? "Lecture des fichiers" : "Lecture du fichier");
    try {
      const parsedShows = await parseImportFiles(files);
      const mergedShows = dedupeShows([...parsedShows, ...shows.filter((show) => !parsedShows.some((parsedShow) => parsedShow.id === show.id))]);
      setShows(mergedShows);
      await persistShows(parsedShows);
      setActiveView("home");
    } catch (error) {
      setSyncState("error");
      setSyncMessage(error instanceof Error ? error.message : "Import impossible.");
    } finally {
      setImporting(false);
    }
  }

  function updateAndPersistShow(showId: string, updater: (show: Show) => Show) {
    const currentShow = shows.find((show) => show.id === showId);
    if (!currentShow) return;
    const updatedShow = updater(currentShow);
    setShows((current) => current.map((show) => (show.id === showId ? updatedShow : show)));
    void persistShow(updatedShow);
  }

  function openShow(showId: string) {
    setSelectedShowId(showId);
    setDetailTab("overview");
  }

  function updateManualStatus(showId: string, manualStatus: ManualStatus) {
    updateAndPersistShow(showId, (show) => ({ ...show, manualStatus }));
  }

  function toggleEpisode(showId: string, episodeId: string, watched: boolean) {
    pendingModalScrollTop.current = document.querySelector<HTMLElement>(".show-modal")?.scrollTop || 0;
    const watchedAt = watched ? new Date().toISOString() : undefined;
    updateAndPersistShow(showId, (show) => ({
      ...show,
      seasons: show.seasons.map((season) => ({
        ...season,
        episodes: season.episodes.map((episode) => (episode.id === episodeId ? { ...episode, watched, watchedAt } : episode)),
      })),
    }));
  }

  function updateEpisodeComment(showId: string, episodeId: string, comment: string) {
    pendingModalScrollTop.current = document.querySelector<HTMLElement>(".show-modal")?.scrollTop || 0;
    updateAndPersistShow(showId, (show) => ({
      ...show,
      seasons: show.seasons.map((season) => ({
        ...season,
        episodes: season.episodes.map((episode) => (episode.id === episodeId ? { ...episode, comment } : episode)),
      })),
    }));
  }

  function validateNextEpisode(show: Show) {
    const next = nextEpisodeForShow(show, false);
    if (next) toggleEpisode(show.id, next.episode.id, true);
  }

  async function addTmdbResult(result: TmdbSearchResult) {
    const title = result.name || result.original_name || "";
    const existing = shows.find((show) => show.id === `tmdb-${result.id}` || normalize(show.title) === normalize(title));
    if (existing) {
      setActiveView("library");
      openShow(existing.id);
      return;
    }

    setAddingTmdbId(result.id);
    setDiscoverMessage("");
    try {
      const hydratedShow = await hydrateTmdbShow(result);
      setShows((current) => {
        const nextShows = [hydratedShow, ...current.filter((show) => show.id !== hydratedShow.id)];
        return nextShows;
      });
      await persistShow(hydratedShow);
      setActiveView("library");
      openShow(hydratedShow.id);
    } catch (error) {
      setDiscoverMessage(error instanceof Error ? error.message : "Impossible d'ajouter cette série.");
    } finally {
      setAddingTmdbId(null);
    }
  }

  const showSearch = activeView === "home" || activeView === "library";
  const searchValue = activeView === "library" ? libraryQuery : discoverQuery;

  if (!authReady) {
    return <LoadingScreen text="Préparation du compte" />;
  }

  if (!supabase) {
    return <ConfigGate />;
  }

  if (!session) {
    return (
      <AuthGate
        authEmail={authEmail}
        authMessage={authMessage}
        authMode={authMode}
        authPassword={authPassword}
        onEmailChange={setAuthEmail}
        onModeChange={setAuthMode}
        onPasswordChange={setAuthPassword}
        onSubmit={handleAuthSubmit}
        syncState={syncState}
      />
    );
  }

  return (
    <div className="app-shell">
      <aside className="rail">
        <div className="brand">
          <span className="brand-mark">Sf</span>
          <div>
            <strong>Serieflow</strong>
            <small>{shows.length.toLocaleString("fr-FR")} séries</small>
          </div>
        </div>
        <nav className="rail-nav" aria-label="Navigation principale">
          {navItems.map((item) => (
            <button className={activeView === item.view ? "nav-item is-active" : "nav-item"} key={item.view} onClick={() => setActiveView(item.view)}>
              {item.icon}
              <span>{item.label}</span>
            </button>
          ))}
        </nav>
        <div className="rail-footer">
          <span>Progression</span>
          <strong>{Math.round((totals.watchedEpisodes / Math.max(totals.availableEpisodes, 1)) * 100)}%</strong>
          <ProgressBar value={Math.round((totals.watchedEpisodes / Math.max(totals.availableEpisodes, 1)) * 100)} />
        </div>
      </aside>

      <main className="workspace">
        <header className="topbar">
          <div>
            <p>{navItems.find((item) => item.view === activeView)?.label}</p>
            <h1>{activeView === "home" ? "Découvrir et reprendre" : titleForView(activeView)}</h1>
          </div>
          {showSearch ? (
            <label className="searchbar">
              <Search size={18} />
              <input
                value={searchValue}
                onChange={(event) => (activeView === "library" ? setLibraryQuery(event.target.value) : setDiscoverQuery(event.target.value))}
                placeholder={activeView === "library" ? "Chercher dans ma bibliothèque" : "Chercher une série"}
              />
            </label>
          ) : null}
        </header>

        {activeView === "home" ? (
          <HomeView
            continueShows={continueShows}
            dormantShows={dormantShows}
            discoverMessage={discoverMessage}
            discoverQuery={discoverQuery}
            discoverResults={discoverResults}
            discoverState={discoverState}
            featuredShow={continueShows[0] || shows.find((show) => show.favorite) || shows[0]}
            libraryCount={shows.length}
            onAddTmdb={addTmdbResult}
            onGoProfile={() => setActiveView("profile")}
            onOpen={openShow}
            onValidateNext={validateNextEpisode}
            upcomingEpisodes={upcomingEpisodes}
            addingTmdbId={addingTmdbId}
          />
        ) : null}

        {activeView === "library" ? (
          <LibraryView filteredShows={filteredLibrary} onOpen={openShow} statusFilter={statusFilter} setStatusFilter={setStatusFilter} />
        ) : null}

        {activeView === "calendar" ? <CalendarView dormantCount={dormantShows.length} upcomingEpisodes={upcomingEpisodes} onOpen={openShow} /> : null}

        {activeView === "history" ? <HistoryView history={recentHistory} onOpen={openShow} /> : null}

        {activeView === "lists" ? <ListsView groups={listGroups} onOpen={openShow} /> : null}

        {activeView === "profile" ? (
          <ProfileView
            dormantCount={dormantShows.length}
            importing={importing}
            onImportFiles={importLibraryFiles}
            onSignOut={signOut}
            syncMessage={syncMessage}
            syncState={syncState}
            totals={totals}
            userEmail={session.user.email || "Compte Serieflow"}
          />
        ) : null}
      </main>

      {selectedShow ? (
        <ShowModal
          key={selectedShow.id}
          detailTab={detailTab}
          onClose={() => setSelectedShowId(null)}
          onEpisodeComment={updateEpisodeComment}
          onManualStatus={updateManualStatus}
          onSetTab={setDetailTab}
          onToggleEpisode={toggleEpisode}
          show={selectedShow}
        />
      ) : null}
    </div>
  );
}

function LoadingScreen(props: { text: string }) {
  return (
    <main className="auth-shell">
      <section className="auth-card">
        <Loader2 className="spin" size={24} />
        <h1>Serieflow</h1>
        <p>{props.text}</p>
      </section>
    </main>
  );
}

function ConfigGate() {
  return (
    <main className="auth-shell">
      <section className="auth-card">
        <Tv2 size={28} />
        <h1>Configuration requise</h1>
        <p>Ajoute `VITE_SUPABASE_URL` et `VITE_SUPABASE_ANON_KEY` dans tes variables d'environnement, puis relance l'app.</p>
      </section>
    </main>
  );
}

function AuthGate(props: {
  authEmail: string;
  authMessage: string;
  authMode: AuthMode;
  authPassword: string;
  onEmailChange: (value: string) => void;
  onModeChange: (mode: AuthMode) => void;
  onPasswordChange: (value: string) => void;
  onSubmit: (event: FormEvent<HTMLFormElement>) => void;
  syncState: SyncState;
}) {
  const busy = props.syncState === "loading";
  return (
    <main className="auth-shell">
      <section className="auth-card is-wide">
        <div className="auth-copy">
          <span className="brand-mark">Sf</span>
          <p>Bibliothèque privée</p>
          <h1>Connecte-toi pour synchroniser tes séries</h1>
          <span>Ton suivi n'est chargé qu'après connexion. PC, téléphone et web partageront le même compte.</span>
        </div>

        <form className="auth-form" onSubmit={props.onSubmit}>
          <div className="tab-row auth-tabs">
            <button className={props.authMode === "login" ? "tab is-active" : "tab"} type="button" onClick={() => props.onModeChange("login")}>
              Connexion
            </button>
            <button className={props.authMode === "signup" ? "tab is-active" : "tab"} type="button" onClick={() => props.onModeChange("signup")}>
              Créer un compte
            </button>
          </div>
          <label className="auth-field">
            <span>Email</span>
            <input autoComplete="email" required type="email" value={props.authEmail} onChange={(event) => props.onEmailChange(event.target.value)} />
          </label>
          <label className="auth-field">
            <span>Mot de passe</span>
            <input
              autoComplete={props.authMode === "login" ? "current-password" : "new-password"}
              minLength={6}
              required
              type="password"
              value={props.authPassword}
              onChange={(event) => props.onPasswordChange(event.target.value)}
            />
          </label>
          {props.authMessage ? <div className="auth-message">{props.authMessage}</div> : null}
          <button className="primary-action auth-submit" disabled={busy} type="submit">
            {busy ? <Loader2 className="spin" size={16} /> : <UserRound size={16} />}
            <span>{props.authMode === "login" ? "Se connecter" : "Créer mon compte"}</span>
          </button>
        </form>
      </section>
    </main>
  );
}

function HomeView(props: {
  continueShows: Show[];
  dormantShows: Show[];
  discoverMessage: string;
  discoverQuery: string;
  discoverResults: TmdbSearchResult[];
  discoverState: DiscoverState;
  featuredShow?: Show;
  libraryCount: number;
  onAddTmdb: (result: TmdbSearchResult) => void;
  onGoProfile: () => void;
  onOpen: (showId: string) => void;
  onValidateNext: (show: Show) => void;
  upcomingEpisodes: CalendarEpisode[];
  addingTmdbId: number | null;
}) {
  const searching = props.discoverQuery.trim().length >= 2;

  if (searching) {
    return (
      <section className="view-stack">
        <SectionHeader kicker="Recherche globale" title="Résultats" note="Ajout direct dans ta bibliothèque" />
        {props.discoverState === "loading" ? <StateLine icon={<Loader2 className="spin" size={18} />} text="Recherche en cours" /> : null}
        {props.discoverState === "empty" ? <StateLine icon={<Search size={18} />} text="Aucun résultat trouvé" /> : null}
        {props.discoverState === "error" ? <StateLine icon={<X size={18} />} text={props.discoverMessage || "Recherche indisponible"} /> : null}
        {props.discoverMessage && props.discoverState !== "error" ? <StateLine icon={<X size={18} />} text={props.discoverMessage} /> : null}
        <div className="discover-grid">
          {props.discoverResults.map((result) => (
            <article className="discover-card" key={result.id}>
              <PosterImage src={tmdbImage(result.poster_path, "w342")} title={result.name || result.original_name || ""} />
              <div>
                <strong>{result.name || result.original_name}</strong>
                <span>{result.first_air_date ? new Date(result.first_air_date).getFullYear() : "Date inconnue"}</span>
                <p>{result.overview || "Résumé indisponible."}</p>
              </div>
              <button className="primary-action" onClick={() => props.onAddTmdb(result)} disabled={props.addingTmdbId === result.id}>
                {props.addingTmdbId === result.id ? <Loader2 className="spin" size={16} /> : <Plus size={16} />}
                <span>Ajouter</span>
              </button>
            </article>
          ))}
        </div>
      </section>
    );
  }

  return (
    <section className="view-stack">
      <OverviewHero
        dormantCount={props.dormantShows.length}
        featuredShow={props.featuredShow}
        onGoProfile={props.onGoProfile}
        onOpen={props.onOpen}
        onValidateNext={props.onValidateNext}
        resumeCount={props.continueShows.length}
        upcomingCount={props.upcomingEpisodes.length}
      />

      <section className="panel">
        <SectionHeader kicker="Reprendre" title="Prochain épisode" note="Validation rapide" />
        {props.continueShows.length ? (
          <div className="resume-list">
            {props.continueShows.map((show) => (
              <ResumeRow key={show.id} show={show} onOpen={props.onOpen} onValidateNext={props.onValidateNext} />
            ))}
          </div>
        ) : props.libraryCount === 0 ? (
          <EmptyImportGuide onGoProfile={props.onGoProfile} />
        ) : (
          <StateLine icon={<Library size={18} />} text="Rien à reprendre pour l'instant." />
        )}
      </section>

      <div className="two-columns">
        <section className="panel">
          <SectionHeader kicker="Calendrier" title="Prochaines sorties" note="Les séries dormantes sont masquées" />
          <CompactEpisodeList episodes={props.upcomingEpisodes.slice(0, 6)} onOpen={props.onOpen} />
        </section>
        <section className="panel">
          <SectionHeader kicker="À trier" title="Séries dormantes" note="Non vues depuis plusieurs mois" />
          <div className="poster-strip">
            {props.dormantShows.slice(0, 8).map((show) => (
              <button className="mini-poster" key={show.id} onClick={() => props.onOpen(show.id)} title={show.title}>
                <PosterImage src={show.posterUrl} title={show.title} />
                <span>{show.title}</span>
              </button>
            ))}
          </div>
        </section>
      </div>
    </section>
  );
}

function OverviewHero(props: {
  dormantCount: number;
  featuredShow?: Show;
  onGoProfile: () => void;
  onOpen: (showId: string) => void;
  onValidateNext: (show: Show) => void;
  resumeCount: number;
  upcomingCount: number;
}) {
  const next = props.featuredShow ? nextEpisodeForShow(props.featuredShow, false) : null;
  const background = props.featuredShow?.backdropUrl || props.featuredShow?.posterUrl;

  return (
    <section className="overview-hero" style={background ? { backgroundImage: `linear-gradient(90deg, rgba(17, 25, 31, 0.92), rgba(17, 25, 31, 0.54)), url(${background})` } : undefined}>
      <div className="overview-copy">
        <p>Vue d'ensemble</p>
        <h2>{props.featuredShow?.title || "Ta bibliothèque"}</h2>
        <span>{next ? `${episodeCode(next.episode)} · ${next.episode.title}` : "Aucun épisode disponible à valider"}</span>
        <div className="overview-pills">
          <strong>{props.resumeCount.toLocaleString("fr-FR")} à reprendre</strong>
          <strong>{props.upcomingCount.toLocaleString("fr-FR")} à venir</strong>
          <strong>{props.dormantCount.toLocaleString("fr-FR")} dormantes</strong>
        </div>
      </div>
      <div className="overview-actions">
        <button
          className="check-action hero-check"
          disabled={!props.featuredShow || !next}
          onClick={() => props.featuredShow && props.onValidateNext(props.featuredShow)}
          title="Valider le prochain épisode"
          aria-label="Valider le prochain épisode"
        >
          <Check size={22} />
        </button>
        <button className="dark-action" onClick={() => (props.featuredShow ? props.onOpen(props.featuredShow.id) : props.onGoProfile())}>
          {props.featuredShow ? "Détails" : "Importer"}
        </button>
      </div>
    </section>
  );
}

function EmptyImportGuide(props: { onGoProfile: () => void }) {
  return (
    <div className="empty-import">
      <div className="empty-import-copy">
        <FileUp size={24} />
        <div>
          <h3>Importe ton export TV Time</h3>
          <p>Le compte est prêt, il manque juste ta bibliothèque. L'import se fait dans Profil avec `serieflow-data.js` ou les fichiers Liberator bruts.</p>
        </div>
      </div>
      <ImportSteps compact />
      <button className="primary-action" type="button" onClick={props.onGoProfile}>
        <UserRound size={16} />
        <span>Aller au profil</span>
      </button>
    </div>
  );
}

function LibraryView(props: {
  filteredShows: Show[];
  onOpen: (showId: string) => void;
  statusFilter: StatusFilter;
  setStatusFilter: (filter: StatusFilter) => void;
}) {
  return (
    <section className="view-stack">
      <div className="filter-row">
        {statusFilters.map((filter) => (
          <button
            className={props.statusFilter === filter.value ? "filter-chip is-active" : "filter-chip"}
            key={filter.value}
            onClick={() => props.setStatusFilter(filter.value)}
          >
            {filter.label}
          </button>
        ))}
      </div>
      <div className="poster-grid">
        {props.filteredShows.map((show) => (
          <button className="show-card" key={show.id} onClick={() => props.onOpen(show.id)}>
            <PosterImage src={show.posterUrl} title={show.title} />
            <strong>{show.title}</strong>
            <span>
              {watchedProgressCount(show)}/{availableEpisodeCount(show)} · {displayStatus(show)}
            </span>
            <ProgressBar value={progressPercent(show)} />
          </button>
        ))}
      </div>
    </section>
  );
}

function CalendarView(props: { dormantCount: number; upcomingEpisodes: CalendarEpisode[]; onOpen: (showId: string) => void }) {
  return (
    <section className="view-stack">
      <section className="panel">
        <SectionHeader
          kicker="Sorties"
          title="Calendrier"
          note={`${props.dormantCount.toLocaleString("fr-FR")} séries dormantes retirées du calendrier`}
        />
        <CompactEpisodeList episodes={props.upcomingEpisodes} onOpen={props.onOpen} />
      </section>
    </section>
  );
}

function HistoryView(props: { history: HistoryEpisode[]; onOpen: (showId: string) => void }) {
  return (
    <section className="view-stack">
      <section className="panel">
        <SectionHeader kicker="Historique" title="Épisodes vus" note="Trié du plus récent au plus ancien" />
        <div className="history-list">
          {props.history.map((item) => (
            <button className="wide-row" key={item.episode.id} onClick={() => props.onOpen(item.show.id)}>
              <BackdropThumb show={item.show} />
              <div>
                <strong>{item.show.title}</strong>
                <span>
                  {episodeCode(item.episode)} · {item.episode.title}
                </span>
              </div>
              <time>{formatDate(item.episode.watchedAt)}</time>
            </button>
          ))}
        </div>
      </section>
    </section>
  );
}

function ListsView(props: { groups: ListGroup[]; onOpen: (showId: string) => void }) {
  return (
    <section className="view-stack">
      {props.groups.map((group, index) => (
        <details className="panel list-panel" key={group.name} open={index < 3}>
          <summary className="list-summary">
            <div>
              <p>Liste</p>
              <h2>{group.name}</h2>
            </div>
            <span>{group.shows.length.toLocaleString("fr-FR")} séries</span>
            <ChevronDown size={18} />
          </summary>
          <div className="list-body">
            <div className="poster-strip is-wide">
              {group.shows.map((show) => (
                <button className="mini-poster" key={show.id} onClick={() => props.onOpen(show.id)} title={show.title}>
                  <PosterImage src={show.posterUrl} title={show.title} />
                  <span>{show.title}</span>
                </button>
              ))}
            </div>
          </div>
        </details>
      ))}
    </section>
  );
}

function ProfileView(props: {
  totals: Totals;
  dormantCount: number;
  importing: boolean;
  onImportFiles: (files: File[]) => void;
  onSignOut: () => void;
  syncMessage: string;
  syncState: SyncState;
  userEmail: string;
}) {
  return (
    <section className="view-stack">
      <div className="metric-grid">
        <Metric icon={<PlayCircle size={20} />} label="Épisodes vus" value={props.totals.watchedEpisodes.toLocaleString("fr-FR")} />
        <Metric icon={<Clock3 size={20} />} label="Temps estimé" value={`${props.totals.hoursWatched.toLocaleString("fr-FR")} h`} />
        <Metric icon={<Tv2 size={20} />} label="Séries" value={props.totals.shows.toLocaleString("fr-FR")} />
      </div>
      <div className="profile-grid">
        <section className="panel">
          <SectionHeader kicker="Compte" title={props.userEmail} note="Session Supabase active" />
          <div className="status-list">
            <StatusLine label="Données" value="Privées" />
            <StatusLine label="Synchronisation" value={labelForSyncState(props.syncState)} />
            <StatusLine label="Message" value={props.syncMessage || "Prêt"} />
          </div>
          <button className="danger-action" type="button" onClick={props.onSignOut}>
            Se déconnecter
          </button>
        </section>
        <section className="panel">
          <SectionHeader kicker="Import" title="Données privées" note="À faire une seule fois depuis ton export" />
          <p className="import-intro">
            Importe le fichier préparé `serieflow-data.js`, ou sélectionne les fichiers bruts TV Time Liberator. Pour récupérer les saisons et épisodes, il faut
            inclure `shows.json`; `shows.csv` seul ne suffit pas.
          </p>
          <ImportSteps />
          <div className="status-list">
            <StatusLine label="Séries dormantes" value={props.dormantCount.toLocaleString("fr-FR")} />
            <StatusLine label="Épisodes annoncés" value={props.totals.futureEpisodes.toLocaleString("fr-FR")} />
            <StatusLine label="Progression" value={`${props.totals.progress}%`} />
          </div>
          <label className={props.importing ? "file-action is-busy" : "file-action"}>
            {props.importing ? "Import en cours" : "Importer un export"}
            <input
              accept=".js,.json,.csv,application/json,text/javascript,text/csv"
              disabled={props.importing}
              multiple
              type="file"
              onChange={(event) => {
                const files = Array.from(event.currentTarget.files || []);
                if (files.length) props.onImportFiles(files);
                event.currentTarget.value = "";
              }}
            />
          </label>
        </section>
      </div>
    </section>
  );
}

function ImportSteps(props: { compact?: boolean }) {
  return (
    <ol className={props.compact ? "import-steps is-compact" : "import-steps"}>
      <li>
        <ShieldCheck size={18} />
        <span>
          <strong>1. Connecte-toi</strong>
          <small>Chaque compte garde sa bibliothèque privée.</small>
        </span>
      </li>
      <li>
        <FileUp size={18} />
        <span>
          <strong>2. Va dans Profil</strong>
          <small>Choisis `serieflow-data.js`, ou sélectionne les fichiers Liberator avec `shows.json`.</small>
        </span>
      </li>
      <li>
        <Smartphone size={18} />
        <span>
          <strong>3. Retrouve tout partout</strong>
          <small>Les épisodes cochés restent synchronisés sur mobile et ordinateur.</small>
        </span>
      </li>
    </ol>
  );
}

function ShowModal(props: {
  detailTab: DetailTab;
  onClose: () => void;
  onEpisodeComment: (showId: string, episodeId: string, comment: string) => void;
  onManualStatus: (showId: string, status: ManualStatus) => void;
  onSetTab: (tab: DetailTab) => void;
  onToggleEpisode: (showId: string, episodeId: string, watched: boolean) => void;
  show: Show;
}) {
  const [openSeasons, setOpenSeasons] = useState<Set<number>>(() => new Set([firstOpenSeason(props.show)]));
  const next = nextEpisodeForShow(props.show);
  const providers = (props.show.watchProviders || []).slice().sort((a, b) => (a.priority || 99) - (b.priority || 99));
  const cast = (props.show.cast || []).slice(0, 10);

  function setSeasonOpen(seasonNumber: number, open: boolean) {
    setOpenSeasons((current) => {
      if (current.has(seasonNumber) === open) return current;
      const nextOpenSeasons = new Set(current);
      if (open) nextOpenSeasons.add(seasonNumber);
      else nextOpenSeasons.delete(seasonNumber);
      return nextOpenSeasons;
    });
  }

  return (
    <div className="modal-layer" role="dialog" aria-modal="true" aria-label={`Détail ${props.show.title}`}>
      <section className="show-modal">
        <div className="modal-hero" style={backdropStyle(props.show)}>
          <button className="close-button" onClick={props.onClose} aria-label="Fermer" title="Fermer">
            <X size={20} />
          </button>
          <div>
            <p>{displayStatus(props.show)}</p>
            <h2>{props.show.title}</h2>
            <span>
              {watchedProgressCount(props.show)}/{availableEpisodeCount(props.show)} épisodes disponibles · {progressPercent(props.show)}%
            </span>
          </div>
        </div>

        <div className="modal-content">
          <aside className="modal-poster">
            <PosterImage src={props.show.posterUrl} title={props.show.title} />
            <label className="select-field">
              <span>Statut</span>
              <select value={props.show.manualStatus || ""} onChange={(event) => props.onManualStatus(props.show.id, event.target.value as ManualStatus)}>
                {manualStatuses.map((status) => (
                  <option value={status.value} key={status.value || "auto"}>
                    {status.label}
                  </option>
                ))}
              </select>
            </label>
            <ProgressBar value={progressPercent(props.show)} />
          </aside>

          <div className="modal-main">
            <div className="tab-row">
              <button className={props.detailTab === "overview" ? "tab is-active" : "tab"} onClick={() => props.onSetTab("overview")}>
                Résumé
              </button>
              <button className={props.detailTab === "episodes" ? "tab is-active" : "tab"} onClick={() => props.onSetTab("episodes")}>
                Saisons / épisodes
              </button>
            </div>

            {props.detailTab === "overview" ? (
              <div className="overview-grid">
                <section>
                  <h3>Résumé</h3>
                  <p>{props.show.summary || "Résumé indisponible."}</p>
                  {next ? (
                    <div className="next-box">
                      <span>Prochain</span>
                      <strong>
                        {episodeCode(next.episode)} · {next.episode.title}
                      </strong>
                      <small>{next.episode.airDate ? formatDate(next.episode.airDate) : "Disponible"}</small>
                    </div>
                  ) : null}
                </section>
                <section>
                  <h3>Où regarder</h3>
                  {providers.length ? (
                    <div className="provider-list">
                      {providers.map((provider) => (
                        <span className="provider-pill" key={`${provider.type}-${provider.name}`}>
                          {provider.logoUrl ? <img src={provider.logoUrl} alt="" /> : null}
                          {provider.name}
                        </span>
                      ))}
                    </div>
                  ) : (
                    <p>Plateformes indisponibles pour le moment.</p>
                  )}
                </section>
                <section className="wide">
                  <h3>Acteurs</h3>
                  {cast.length ? (
                    <div className="cast-grid">
                      {cast.map((person) => (
                        <article className="cast-card" key={`${person.actor}-${person.character || ""}`}>
                          <Avatar src={person.profileUrl} label={person.actor} />
                          <div>
                            <strong>{person.actor}</strong>
                            <span>{person.character || "Personnage inconnu"}</span>
                          </div>
                        </article>
                      ))}
                    </div>
                  ) : (
                    <p>Distribution indisponible.</p>
                  )}
                </section>
              </div>
            ) : (
              <div className="season-list">
                {props.show.seasons
                  .filter((season) => season.number > 0)
                  .map((season) => (
                    <details
                      className="season-block"
                      key={season.number}
                      open={openSeasons.has(season.number)}
                      onToggle={(event) => setSeasonOpen(season.number, event.currentTarget.open)}
                    >
                      <summary>
                        <strong>{season.title || `Saison ${season.number}`}</strong>
                        <span>{season.episodes.length} épisodes</span>
                      </summary>
                      <div className="episode-list">
                        {season.episodes.map((episode) => (
                          <EpisodeDetailRow
                            episode={episode}
                            key={episode.id}
                            onComment={(comment) => props.onEpisodeComment(props.show.id, episode.id, comment)}
                            onToggle={(watched) => props.onToggleEpisode(props.show.id, episode.id, watched)}
                          />
                        ))}
                      </div>
                    </details>
                  ))}
              </div>
            )}
          </div>
        </div>
      </section>
    </div>
  );
}

function EpisodeDetailRow(props: { episode: Episode; onComment: (comment: string) => void; onToggle: (watched: boolean) => void }) {
  const [comment, setComment] = useState(props.episode.comment || "");

  useEffect(() => {
    setComment(props.episode.comment || "");
  }, [props.episode.comment, props.episode.id]);

  function saveComment() {
    if (comment === (props.episode.comment || "")) return;
    props.onComment(comment);
  }

  return (
    <details className="episode-detail">
      <summary>
        <input
          aria-label={`Marquer ${episodeCode(props.episode)} comme vu`}
          checked={props.episode.watched}
          onChange={(event) => props.onToggle(event.currentTarget.checked)}
          onClick={(event) => event.stopPropagation()}
          type="checkbox"
        />
        <span className="episode-code">{episodeCode(props.episode)}</span>
        <div className="episode-title-cell">
          <strong>{props.episode.title}</strong>
          {props.episode.comment ? (
            <small>
              <MessageSquare size={13} />
              Note
            </small>
          ) : null}
        </div>
        <time>{props.episode.airDate ? formatDate(props.episode.airDate) : "Sans date"}</time>
        <ChevronDown className="episode-chevron" size={18} />
      </summary>
      <div className={props.episode.stillUrl ? "episode-detail-body" : "episode-detail-body is-text-only"}>
        {props.episode.stillUrl ? <img className="episode-still" src={props.episode.stillUrl} alt="" loading="lazy" /> : null}
        <div className="episode-detail-copy">
          <p>{props.episode.summary || "Résumé indisponible pour cet épisode."}</p>
          <div className="episode-meta-row">
            <span>{props.episode.airDate ? formatDate(props.episode.airDate) : "Date inconnue"}</span>
            <span>{props.episode.runtime ? `${props.episode.runtime} min` : "Durée inconnue"}</span>
            {props.episode.rating != null ? <span>Note TV Time {props.episode.rating}</span> : null}
          </div>
          <label className="episode-comment">
            <span>Commentaire personnel</span>
            <textarea
              onBlur={saveComment}
              onChange={(event) => setComment(event.currentTarget.value)}
              placeholder="Ajouter une note sur cet épisode"
              value={comment}
            />
          </label>
        </div>
      </div>
    </details>
  );
}

function ResumeRow(props: { show: Show; onOpen: (showId: string) => void; onValidateNext: (show: Show) => void }) {
  const next = nextEpisodeForShow(props.show);
  return (
    <article className="resume-row">
      <button className="poster-button" onClick={() => props.onOpen(props.show.id)} title={props.show.title}>
        <PosterImage src={props.show.posterUrl} title={props.show.title} />
      </button>
      <div>
        <strong>{props.show.title}</strong>
        <span>{next ? `${episodeCode(next.episode)} · ${next.episode.title}` : "À jour"}</span>
      </div>
      <em>{progressPercent(props.show)}%</em>
      <button className="check-action" onClick={() => props.onValidateNext(props.show)} aria-label="Valider le prochain épisode" title="Valider le prochain épisode">
        <Check size={18} />
      </button>
    </article>
  );
}

function CompactEpisodeList(props: { episodes: CalendarEpisode[]; onOpen: (showId: string) => void }) {
  if (!props.episodes.length) return <StateLine icon={<CalendarDays size={18} />} text="Aucune sortie à afficher" />;
  return (
    <div className="compact-list">
      {props.episodes.map((item) => (
        <button className="wide-row" key={`${item.show.id}-${item.episode.id}`} onClick={() => props.onOpen(item.show.id)}>
          <BackdropThumb show={item.show} />
          <div>
            <strong>{item.show.title}</strong>
            <span>
              {episodeCode(item.episode)} · {item.episode.title}
            </span>
          </div>
          <time>{formatDate(item.episode.airDate)}</time>
        </button>
      ))}
    </div>
  );
}

function Metric(props: { icon: ReactNode; label: string; value: string }) {
  return (
    <article className="metric">
      {props.icon}
      <span>{props.label}</span>
      <strong>{props.value}</strong>
    </article>
  );
}

function SectionHeader(props: { kicker: string; title: string; note?: string }) {
  return (
    <div className="section-head">
      <div>
        <p>{props.kicker}</p>
        <h2>{props.title}</h2>
      </div>
      {props.note ? <span>{props.note}</span> : null}
    </div>
  );
}

function StateLine(props: { icon: ReactNode; text: string }) {
  return (
    <div className="state-line">
      {props.icon}
      <span>{props.text}</span>
    </div>
  );
}

function StatusLine(props: { label: string; value: string }) {
  return (
    <div className="status-line">
      <span>{props.label}</span>
      <strong>{props.value}</strong>
    </div>
  );
}

function labelForSyncState(state: SyncState): string {
  const labels: Record<SyncState, string> = {
    idle: "Prêt",
    loading: "Chargement",
    saving: "Sauvegarde",
    saved: "Synchronisée",
    error: "Erreur",
  };
  return labels[state];
}

function ProgressBar(props: { value: number }) {
  return (
    <div className="progress-track" aria-label={`Progression ${props.value}%`}>
      <span style={{ width: `${Math.min(100, Math.max(0, props.value))}%` }} />
    </div>
  );
}

function PosterImage(props: { src?: string; title: string }) {
  if (props.src) return <img className="poster-image" src={props.src} alt="" loading="lazy" />;
  return <span className="poster-fallback">{initials(props.title)}</span>;
}

function BackdropThumb(props: { show: Show }) {
  if (props.show.backdropUrl) return <img className="backdrop-thumb" src={props.show.backdropUrl} alt="" loading="lazy" />;
  return <span className="backdrop-thumb is-empty">{initials(props.show.title)}</span>;
}

function Avatar(props: { src?: string; label: string }) {
  if (props.src) return <img className="avatar" src={props.src} alt="" loading="lazy" />;
  return <span className="avatar is-empty">{initials(props.label)}</span>;
}

function titleForView(view: View): string {
  const titles: Record<View, string> = {
    home: "Découvrir et reprendre",
    library: "Ma bibliothèque",
    calendar: "Sorties à venir",
    history: "Historique",
    lists: "Listes",
    profile: "Profil",
  };
  return titles[view];
}

interface Totals {
  shows: number;
  watchedEpisodes: number;
  availableEpisodes: number;
  futureEpisodes: number;
  hoursWatched: number;
  progress: number;
}

interface CalendarEpisode {
  show: Show;
  episode: Episode;
}

interface HistoryEpisode {
  show: Show;
  episode: Episode;
}

interface ListGroup {
  name: string;
  shows: Show[];
}

function buildTotals(shows: Show[]): Totals {
  const watchedEpisodes = shows.reduce((total, show) => total + watchedProgressCount(show), 0);
  const availableEpisodes = shows.reduce((total, show) => total + availableEpisodeCount(show), 0);
  const futureEpisodes = shows.reduce((total, show) => total + futureEpisodeCount(show), 0);
  const watchedMinutes = shows.reduce(
    (total, show) => total + flatEpisodes(show).reduce((episodeTotal, episode) => episodeTotal + (episode.watched ? episode.runtime || 42 : 0), 0),
    0,
  );
  return {
    shows: shows.length,
    watchedEpisodes,
    availableEpisodes,
    futureEpisodes,
    hoursWatched: Math.round(watchedMinutes / 60),
    progress: Math.round((watchedEpisodes / Math.max(availableEpisodes, 1)) * 100),
  };
}

function buildUpcoming(shows: Show[]): CalendarEpisode[] {
  return shows
    .filter(isCalendarEligible)
    .flatMap((show) =>
      flatEpisodes(show)
        .filter((episode) => !episode.watched && isEpisodeFuture(episode))
        .map((episode) => ({ show, episode })),
    )
    .sort((a, b) => new Date(a.episode.airDate || "").getTime() - new Date(b.episode.airDate || "").getTime())
    .slice(0, 30);
}

function buildHistory(shows: Show[]): HistoryEpisode[] {
  return shows
    .flatMap((show) =>
      flatEpisodes(show)
        .filter((episode) => episode.watched && episode.watchedAt)
        .map((episode) => ({ show, episode })),
    )
    .sort((a, b) => new Date(b.episode.watchedAt || "").getTime() - new Date(a.episode.watchedAt || "").getTime())
    .slice(0, 60);
}

function buildListGroups(shows: Show[]): ListGroup[] {
  const groups = new Map<string, Show[]>();
  shows.forEach((show) => {
    const names = new Set(show.listNames || []);
    if (show.favorite) names.add("Favoris");
    names.forEach((name) => {
      if (!groups.has(name)) groups.set(name, []);
      groups.get(name)?.push(show);
    });
  });
  return Array.from(groups.entries())
    .map(([name, groupShows]) => ({ name, shows: groupShows.sort((a, b) => a.title.localeCompare(b.title, "fr")) }))
    .sort((a, b) => a.name.localeCompare(b.name, "fr"));
}

function firstOpenSeason(show: Show): number {
  const next = nextEpisodeForShow(show);
  if (next) return next.episode.season;
  return show.seasons.find((season) => season.number > 0)?.number || 1;
}

function dedupeShows(shows: Show[]): Show[] {
  const seen = new Set<string>();
  return shows.filter((show) => {
    if (seen.has(show.id)) return false;
    seen.add(show.id);
    return true;
  });
}

interface ImportPayload {
  name: string;
  text: string;
}

async function parseImportFiles(files: File[]): Promise<Show[]> {
  const payloads = await Promise.all(files.map(async (file) => ({ name: file.name.toLowerCase(), text: await file.text() })));

  for (const payload of payloads) {
    const preparedShows = tryParseSerieflowImport(payload.text);
    if (preparedShows.length) return preparedShows;
  }

  const showsPayload = payloads.find((payload) => payload.name === "shows.json");
  if (showsPayload) return parseLiberatorJsonImport(payloads, showsPayload);

  if (payloads.some((payload) => payload.name === "shows.csv")) {
    throw new Error("J'ai bien trouvé shows.csv, mais il faut shows.json pour récupérer les saisons et épisodes. Sélectionne tout l'export Liberator si tu l'as.");
  }

  throw new Error("Aucun fichier compatible trouvé. Importe serieflow-data.js ou sélectionne les fichiers Liberator avec shows.json.");
}

function tryParseSerieflowImport(source: string): Show[] {
  try {
    return parseSerieflowImport(source);
  } catch {
    return [];
  }
}

function parseSerieflowImport(source: string): Show[] {
  const trimmed = source.trim();
  let jsonSource = trimmed;
  const assignmentMatch = trimmed.match(/(?:window\.)?SERIEFLOW_BOOTSTRAP\s*=\s*([\s\S]*?);?\s*$/);
  if (assignmentMatch?.[1]) jsonSource = assignmentMatch[1];

  const payload = JSON.parse(jsonSource) as { shows?: unknown };
  if (!Array.isArray(payload.shows)) {
    throw new Error("Le fichier importé ne contient pas de bibliothèque Serieflow valide.");
  }

  const importedShows = payload.shows.filter(isValidShow);
  if (!importedShows.length) {
    throw new Error("Aucune série valide trouvée dans ce fichier.");
  }
  return dedupeShows(importedShows);
}

function parseLiberatorJsonImport(payloads: ImportPayload[], showsPayload: ImportPayload): Show[] {
  const showsExport = JSON.parse(showsPayload.text) as unknown;
  if (!Array.isArray(showsExport)) {
    throw new Error("shows.json n'a pas le format attendu.");
  }

  const favoritesPayload = payloads.find((payload) => payload.name === "favorites.json");
  const listsPayload = payloads.find((payload) => payload.name === "lists.json");
  const favoritesExport = favoritesPayload ? safeJsonParse<{ shows?: unknown[] }>(favoritesPayload.text) : { shows: [] };
  const listsExport = listsPayload ? safeJsonParse<unknown[]>(listsPayload.text) : [];
  const favorites = new Set((favoritesExport.shows || []).map(liberatorContentKey));
  const listMembership = mapLiberatorLists(Array.isArray(listsExport) ? listsExport : []);

  const importedShows = showsExport.map((show, index) => normalizeLiberatorShow(show, favorites, listMembership, index)).filter(isValidShow);
  if (!importedShows.length) {
    throw new Error("Aucune série valide trouvée dans shows.json.");
  }
  return dedupeShows(importedShows);
}

function normalizeLiberatorShow(value: unknown, favorites: Set<string>, listMembership: Map<string, string[]>, index: number): Show {
  const show = value as Record<string, any>;
  const title = String(show?.title || show?.name || `Série ${index + 1}`);
  const tvdbId = numberOrNull(show?.id?.tvdb);
  const key = liberatorContentKey(show);

  return {
    id: `show-${slugify(title)}-${tvdbId || index}`,
    title,
    status: mapLiberatorStatus(show?.status),
    sourceStatus: typeof show?.status === "string" ? show.status : "",
    manualStatus: "",
    favorite: favorites.has(key),
    summary: "",
    cast: [],
    genres: [],
    watchProviders: [],
    watchProviderLink: "",
    listNames: listMembership.get(key) || [],
    seasons: Array.isArray(show?.seasons)
      ? show.seasons.map((season: Record<string, any>) => {
          const seasonNumber = Number(season?.number) || 0;
          return {
            number: seasonNumber,
            title: seasonNumber === 0 ? "Spéciaux" : `Saison ${seasonNumber}`,
            episodes: Array.isArray(season?.episodes)
              ? season.episodes.map((episode: Record<string, any>) => {
                  const episodeNumber = Number(episode?.number) || 0;
                  const watched = Boolean(episode?.is_watched || episode?.watched);
                  return {
                    id: `s${seasonNumber}-e${episodeNumber}`,
                    tvdbId: numberOrNull(episode?.id?.tvdb),
                    season: seasonNumber,
                    number: episodeNumber,
                    special: Boolean(episode?.special),
                    title: episode?.special ? `Spécial ${episodeNumber}` : `Épisode ${episodeNumber}`,
                    summary: "",
                    airDate: "",
                    runtime: 45,
                    watched,
                    watchedAt: watched ? String(episode?.watched_at || episode?.watchedAt || "") : "",
                    rating: episode?.rating ?? null,
                    comment: "",
                  };
                })
              : [],
          };
        })
      : [],
  };
}

function mapLiberatorLists(lists: unknown[]): Map<string, string[]> {
  const membership = new Map<string, string[]>();
  lists.forEach((value) => {
    const list = value as Record<string, any>;
    if (!Array.isArray(list?.shows) || !list?.name) return;
    list.shows.forEach((show: unknown) => {
      const key = liberatorContentKey(show);
      const names = membership.get(key) || [];
      names.push(String(list.name));
      membership.set(key, names);
    });
  });
  return membership;
}

function liberatorContentKey(value: unknown): string {
  const item = value as Record<string, any>;
  const tvdb = numberOrNull(item?.id?.tvdb || item?.tvdbId || item?.tvdb_id);
  if (tvdb) return `tvdb:${tvdb}`;
  const imdb = item?.id?.imdb || item?.imdbId || item?.imdb_id;
  if (imdb && imdb !== "-1") return `imdb:${imdb}`;
  return `title:${slugify(String(item?.title || item?.name || ""))}`;
}

function mapLiberatorStatus(status: unknown): Show["status"] {
  const labels: Record<string, Show["status"]> = {
    up_to_date: "À jour",
    stopped: "En pause",
    continuing: "En cours",
    not_started_yet: "À voir",
    watch_later: "À voir",
  };
  return typeof status === "string" ? labels[status] || "En cours" : "En cours";
}

function safeJsonParse<T>(source: string): T {
  try {
    return JSON.parse(source) as T;
  } catch {
    return {} as T;
  }
}

function isValidShow(value: unknown): value is Show {
  if (!value || typeof value !== "object") return false;
  const show = value as Partial<Show>;
  return typeof show.id === "string" && typeof show.title === "string" && Array.isArray(show.seasons);
}

async function hydrateTmdbShow(result: TmdbSearchResult): Promise<Show> {
  const detail = await tmdbRequest<TmdbShowDetail>(`/tv/${result.id}`, {
    language: "fr-FR",
    append_to_response: "credits,watch/providers",
  });
  const runtime = detail.episode_run_time?.[0] || 42;
  const seasonSummaries = (detail.seasons || []).filter((season) => (season.season_number || 0) > 0).slice(0, 24);
  const seasons = await Promise.all(
    seasonSummaries.map(async (season): Promise<Season> => {
      try {
        const payload = await tmdbRequest<TmdbSeasonDetail>(`/tv/${result.id}/season/${season.season_number}`, {
          language: "fr-FR",
        });
        const seasonNumber = payload.season_number || season.season_number || 0;
        return {
          number: seasonNumber,
          title: payload.name || season.name || `Saison ${seasonNumber}`,
          episodes: (payload.episodes || []).map((episode) => ({
            id: `tmdb-${result.id}-s${seasonNumber}-e${episode.episode_number || episode.id}`,
            season: seasonNumber,
            number: episode.episode_number || 0,
            title: episode.name || `Épisode ${episode.episode_number || ""}`.trim(),
            summary: episode.overview || "",
            airDate: episode.air_date || undefined,
            runtime: episode.runtime || runtime,
            watched: false,
          })),
        };
      } catch {
        return {
          number: season.season_number || 0,
          title: season.name || `Saison ${season.season_number || ""}`.trim(),
          episodes: [],
        };
      }
    }),
  );

  return {
    id: `tmdb-${result.id}`,
    title: detail.name || result.name || result.original_name || "Série sans titre",
    originalTitle: detail.original_name || result.original_name,
    summary: detail.overview || result.overview || "",
    posterUrl: tmdbImage(detail.poster_path || result.poster_path, "w500"),
    backdropUrl: tmdbImage(detail.backdrop_path || result.backdrop_path, "w1280"),
    tmdbStatus: detail.status,
    manualStatus: "À voir",
    favorite: false,
    genres: (detail.genres || []).map((genre) => genre.name),
    cast: (detail.credits?.cast || [])
      .slice()
      .sort((a, b) => (a.order || 0) - (b.order || 0))
      .slice(0, 14)
      .map((person) => ({
        actor: person.name || "Acteur inconnu",
        character: person.character || "",
        profileUrl: tmdbImage(person.profile_path, "w185"),
      })),
    watchProviders: extractProviders(detail),
    watchProviderLink: detail["watch/providers"]?.results?.FR?.link,
    listNames: [],
    seasons,
  };
}

function extractProviders(detail: TmdbShowDetail): WatchProvider[] {
  const france = detail["watch/providers"]?.results?.FR;
  if (!france) return [];
  const providers: WatchProvider[] = [];
  (["flatrate", "free", "ads", "rent", "buy"] as const).forEach((type) => {
    (france[type] || []).forEach((provider) => {
      if (!provider.provider_name) return;
      providers.push({
        type,
        name: provider.provider_name,
        logoUrl: tmdbImage(provider.logo_path, "w92"),
        priority: provider.display_priority,
      });
    });
  });
  const seen = new Set<string>();
  return providers.filter((provider) => {
    const key = `${provider.type}-${provider.name}`;
    if (seen.has(key)) return false;
    seen.add(key);
    return true;
  });
}

async function tmdbRequest<T>(path: string, params: Record<string, string | number | boolean>): Promise<T> {
  const url = new URL("/api/tmdb", window.location.origin);
  url.searchParams.set("path", path);
  Object.entries(params).forEach(([key, value]) => url.searchParams.set(key, String(value)));
  const response = await fetch(url.toString());
  const payload = await response.json().catch(() => ({}));
  if (!response.ok || payload?.success === false) {
    const message =
      typeof payload?.error === "string"
        ? payload.error
        : typeof payload?.status_message === "string"
          ? payload.status_message
          : "Le proxy TMDB n'a pas répondu.";
    throw new Error(message);
  }
  return payload as T;
}

function normalize(value: string): string {
  return value
    .normalize("NFD")
    .replace(/\p{Diacritic}/gu, "")
    .toLowerCase()
    .trim();
}

function slugify(value: string): string {
  return normalize(value)
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/(^-|-$)/g, "");
}

function numberOrNull(value: unknown): number | null {
  const number = Number(value);
  return Number.isFinite(number) && number > 0 ? number : null;
}

function tmdbImage(path?: string, size = "w500"): string | undefined {
  return path ? `https://image.tmdb.org/t/p/${size}${path}` : undefined;
}

function backdropStyle(show: Show) {
  return show.backdropUrl
    ? {
        backgroundImage: `linear-gradient(90deg, rgba(12, 18, 22, 0.98), rgba(12, 18, 22, 0.76), rgba(12, 18, 22, 0.36)), url(${show.backdropUrl})`,
      }
    : undefined;
}

function episodeCode(episode: Episode): string {
  return `S${episode.season} E${episode.number}`;
}

function formatDate(value?: string): string {
  if (!value) return "Sans date";
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return "Sans date";
  return new Intl.DateTimeFormat("fr-FR", { day: "2-digit", month: "short", year: "numeric" }).format(date);
}

function initials(value: string): string {
  return value
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((part) => part[0]?.toUpperCase())
    .join("");
}
