/* ==================================================================
   Pareo Suizo — lógica pura (sin tocar la base de datos).
   Implementa los requerimientos:
   - Ronda 1: pareo aleatorio, AUTOWIN si el número de jugadores es impar.
   - Rondas siguientes (como KTS): por puntaje y al azar dentro del
     mismo puntaje, sin repetir rivales, downpairing al puntaje más
     cercano, AUTOWIN al azar entre los de menor puntaje sin AUTOWIN.
   - Desempates: P, OP%, OOP%, SL (en ese orden).
   ================================================================== */

function shuffle(arr) {
  const a = [...arr];
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
}

/* ---------------- Estadísticas por jugador ---------------- */

// Para cada jugador arma la lista de rondas que ha jugado:
// { roundNumber, opponentId (null = AUTOWIN/AUTOLOSE), outcome }
// outcome: 'win' | 'loss' | 'double_loss' | 'draw'
// Una ronda solo se toma en cuenta si TODOS sus resultados ya están
// capturados (los AUTOWIN/AUTOLOSE ya nacen resueltos). Mientras falte
// aunque sea un resultado, la ronda completa se ignora en standings.
function isRoundFullyResolved(round) {
  return round.matches.every((m) => m.playerBId == null || m.result != null);
}

function buildPlayerRounds(tournament) {
  const roundsByPlayer = {};
  tournament.players.forEach((p) => {
    roundsByPlayer[p.id] = [];
  });

  tournament.rounds.forEach((round) => {
    if (!isRoundFullyResolved(round)) return; // ronda incompleta: no cuenta todavía

    round.matches.forEach((m) => {
      if (!m.result) return; // resultado pendiente, no cuenta todavía

      if (m.playerBId == null) {
        // AUTOWIN (bye_win) o AUTOLOSE (bye_loss)
        const outcome = m.result === "bye_loss" ? "loss" : "win";
        if (roundsByPlayer[m.playerAId]) {
          roundsByPlayer[m.playerAId].push({
            roundNumber: round.roundNumber,
            opponentId: null,
            outcome,
          });
        }
        return;
      }

      let outcomeA;
      let outcomeB;
      if (m.result === "a_win") {
        outcomeA = "win";
        outcomeB = "loss";
      } else if (m.result === "b_win") {
        outcomeA = "loss";
        outcomeB = "win";
      } else if (m.result === "draw") {
        outcomeA = "draw";
        outcomeB = "draw";
      } else {
        // 'double_loss': ambos jugadores pierden
        outcomeA = "double_loss";
        outcomeB = "double_loss";
      }

      if (roundsByPlayer[m.playerAId]) {
        roundsByPlayer[m.playerAId].push({
          roundNumber: round.roundNumber,
          opponentId: m.playerBId,
          outcome: outcomeA,
        });
      }
      if (roundsByPlayer[m.playerBId]) {
        roundsByPlayer[m.playerBId].push({
          roundNumber: round.roundNumber,
          opponentId: m.playerAId,
          outcome: outcomeB,
        });
      }
    });
  });

  return roundsByPlayer;
}

// Record propio de un jugador: rondas ganadas / número de rondas
// (donde un empate cuenta como 1/3 de triunfo, misma proporción que
// 1 de los 3 puntos que da una victoria). Cada AUTOWIN/AUTOLOSE
// cuenta exactamente igual que una partida real, sin excepciones.
// Trunca una fracción (0-1) a 2 decimales de porcentaje (4 decimales de
// fracción), sin redondear. El pequeño epsilon evita que errores de punto
// flotante (p.ej. 0.5759999999999998 en vez de 0.576) le resten una centésima
// al truncar. Este es el valor que se usa TANTO para ordenar standings COMO
// para mostrar en pantalla, para que nunca se vean desalineados.
function truncatePercent(x) {
  return Math.trunc(x * 10000 + 1e-9) / 10000;
}

function ownRecord(rounds) {
  const played = rounds.length;
  if (!played) return 0;
  const wins = rounds.filter((r) => r.outcome === "win").length;
  const draws = rounds.filter((r) => r.outcome === "draw").length;
  return truncatePercent((wins + draws / 3) / played);
}

// Calcula puntos, record propio, OW% (Opponents Winrate), OOW%
// (Opponents' Opponents Winrate) y SL para todos los jugadores de un
// torneo, a partir de todas las rondas ya resueltas.
function computeStats(tournament) {
  const roundsByPlayer = buildPlayerRounds(tournament);
  const ids = Object.keys(roundsByPlayer);

  const points = {};
  const record = {};
  ids.forEach((id) => {
    const rounds = roundsByPlayer[id];
    const wins = rounds.filter((r) => r.outcome === "win").length;
    const draws = rounds.filter((r) => r.outcome === "draw").length;
    points[id] = wins * 3 + draws * 1;
    record[id] = ownRecord(rounds);
  });

  // OW% (Opponents Winrate): promedio del winrate de cada RIVAL REAL,
  // dividido entre la cantidad de rivales reales que tuvo (se omiten
  // por completo las rondas de AUTOWIN/AUTOLOSE, tanto de la suma
  // como del divisor, porque no hay rival real en esas rondas).
  const owPercent = {};
  ids.forEach((id) => {
    const opponentIds = roundsByPlayer[id]
      .filter((r) => r.opponentId != null)
      .map((r) => r.opponentId);
    if (!opponentIds.length) {
      owPercent[id] = 0;
      return;
    }
    const sum = opponentIds.reduce((s, oid) => s + (record[oid] ?? 0), 0);
    owPercent[id] = truncatePercent(sum / opponentIds.length);
  });

  // OOW% (Opponents' Opponents Winrate): promedio del OW% de cada
  // rival real, mismo criterio de omitir AUTOWIN/AUTOLOSE.
  const oowPercent = {};
  ids.forEach((id) => {
    const opponentIds = roundsByPlayer[id]
      .filter((r) => r.opponentId != null)
      .map((r) => r.opponentId);
    if (!opponentIds.length) {
      oowPercent[id] = 0;
      return;
    }
    const sum = opponentIds.reduce((s, oid) => s + (owPercent[oid] ?? 0), 0);
    oowPercent[id] = truncatePercent(sum / opponentIds.length);
  });

  // SL (Square Loss): suma de (número de ronda)^2 por cada ronda
  // perdida (derrota normal, doble derrota o AUTOLOSE).
  const sl = {};
  ids.forEach((id) => {
    sl[id] = roundsByPlayer[id]
      .filter((r) => r.outcome === "loss" || r.outcome === "double_loss")
      .reduce((s, r) => s + r.roundNumber * r.roundNumber, 0);
  });

  const roundsPlayed = {};
  const opponentsOf = {};
  ids.forEach((id) => {
    roundsPlayed[id] = roundsByPlayer[id].length;
    opponentsOf[id] = new Set(
      roundsByPlayer[id].filter((r) => r.opponentId != null).map((r) => r.opponentId)
    );
  });

  return { points, record, owPercent, oowPercent, sl, roundsPlayed, opponentsOf, roundsByPlayer };
}

// Standings ordenados: Puntos desc, OP% desc, OOP% desc, SL desc.
function computeStandings(tournament) {
  const stats = computeStats(tournament);
  const rows = tournament.players.map((p) => ({
    id: p.id,
    name: p.name,
    deck: p.deck || null,
    enabled: p.enabled,
    disabledRound: p.disabledRound ?? null,
    points: stats.points[p.id] || 0,
    owPercent: stats.owPercent[p.id] || 0,
    oowPercent: stats.oowPercent[p.id] || 0,
    sl: stats.sl[p.id] || 0,
    roundsPlayed: stats.roundsPlayed[p.id] || 0,
  }));

  rows.sort(
    (a, b) =>
      b.points - a.points ||
      b.owPercent - a.owPercent ||
      b.oowPercent - a.oowPercent ||
      b.sl - a.sl ||
      a.name.localeCompare(b.name)
  );

  return rows.map((r, i) => ({ ...r, rank: i + 1 }));
}

/* ---------------- Generación de pareos ---------------- */

// Busca el pareo recorriendo de mayor a menor puntaje: cada jugador se
// enfrenta al rival disponible de puntaje más cercano. Si más abajo
// alguien se queda sin rival válido, se regresa y prueba otra opción.
// `list` ya viene ordenada; `budget` evita búsquedas interminables.
function matchPlayers(list, stats, rematchesLeft, budget) {
  if (!list.length) return [];
  if (--budget.steps < 0) return null;
  const [a, ...rest] = list;
  const points = (p) => stats.points[p.id] || 0;
  const played = (p) => stats.opponentsOf[a.id]?.has(p.id) ? 1 : 0;
  // sort es estable: dentro del mismo puntaje se conserva el orden al azar.
  const candidates = [...rest].sort(
    (x, y) => played(x) - played(y) || points(y) - points(x)
  );
  for (const b of candidates) {
    const cost = played(b);
    if (cost > rematchesLeft) continue;
    const others = matchPlayers(
      rest.filter((p) => p !== b), stats, rematchesLeft - cost, budget
    );
    if (others) return [{ playerAId: a.id, playerBId: b.id }, ...others];
    if (budget.steps < 0) break;
  }
  return null;
}

// Devuelve [{ playerAId, playerBId }] para la siguiente ronda.
// playerBId === null significa AUTOWIN.
function generatePairings(tournament) {
  const activePlayers = tournament.players.filter((p) => p.enabled);
  const stats = computeStats(tournament);
  const points = (p) => stats.points[p.id] || 0;
  const hadAutowin = (p) =>
    (stats.roundsByPlayer[p.id] || []).some((r) => r.opponentId == null && r.outcome === "win");

  // Como en KTS: orden por puntos y AL AZAR dentro del mismo puntaje
  // (los desempates solo sirven para la tabla, no para parear).
  // En la ronda 1 todos tienen 0, así que es totalmente al azar.
  const pool = shuffle(activePlayers).sort((a, b) => points(b) - points(a));

  // AUTOWIN: al azar entre los de menor puntaje que no lo hayan tenido.
  let byes = [null];
  if (pool.length % 2 === 1) {
    const lowestFirst = shuffle(pool).sort((a, b) => points(a) - points(b));
    byes = [...lowestFirst.filter((p) => !hadAutowin(p)), ...lowestFirst.filter(hadAutowin)];
  }

  // Primero sin repetir rivales; solo si es imposible, con las menos repeticiones.
  for (let rematches = 0; rematches <= pool.length / 2; rematches++) {
    for (const bye of byes) {
      const pairs = matchPlayers(
        pool.filter((p) => p !== bye), stats, rematches, { steps: 20000 }
      );
      if (pairs) {
        if (bye) pairs.push({ playerAId: bye.id, playerBId: null });
        return pairs;
      }
    }
  }

  // Red de seguridad: parejas en orden de puntaje.
  const rest = pool.filter((p) => p !== byes[0]);
  const pairs = [];
  for (let i = 0; i < rest.length; i += 2) {
    pairs.push({ playerAId: rest[i].id, playerBId: rest[i + 1].id });
  }
  if (byes[0]) pairs.push({ playerAId: byes[0].id, playerBId: null });
  return pairs;
}

export { computeStandings, computeStats, generatePairings, isRoundFullyResolved, truncatePercent };
