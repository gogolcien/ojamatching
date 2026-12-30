import { useState } from "react";
import { View, Text, ScrollView, StyleSheet, Pressable } from "react-native";
import { colors, spacing } from "../lib/theme";
import { Button } from "./ui";

const BYE = "*** BYE ***";

// Forma el pareo elegido. Quien se quede sin oponente recibe AUTOWIN.
// idB === null significa darle AUTOWIN a idA.
export function applyPair(pairs, idA, idB) {
  const chosen = [idA, idB].filter(Boolean);
  const next = [];
  let placed = false;
  for (const p of pairs) {
    const ids = [p.aId, p.bId].filter(Boolean);
    const left = ids.filter((id) => !chosen.includes(id));
    if (left.length === ids.length) {
      next.push(p);
      continue;
    }
    // El nuevo pareo ocupa la mesa del primer jugador elegido.
    if (ids.includes(idA)) {
      next.push({ aId: idA, bId: idB });
      placed = true;
    }
    left.forEach((id) => next.push({ aId: id, bId: null }));
  }
  if (!placed) next.push({ aId: idA, bId: idB });
  // Las mesas con AUTOWIN van al final, como en KTS.
  return [...next.filter((p) => p.bId), ...next.filter((p) => !p.bId)];
}

// Editor de pareos manuales del suizo, con la tabla al estilo KTS.
export default function SwissManualEditor({ round, playerById, onSave, onCancel }) {
  const [pairs, setPairs] = useState(round.matches.map((m) => ({ aId: m.playerAId, bId: m.playerBId })));
  const [picks, setPicks] = useState([]); // ids elegidos; null = BYE

  const nameOf = (id) => (id ? playerById(id)?.name || "?" : BYE);

  function toggle(id) {
    setPicks((prev) => {
      if (prev.includes(id)) return prev.filter((x) => x !== id);
      return prev.length < 2 ? [...prev, id] : [prev[0], id];
    });
  }

  // El BYE nunca va como Jugador 1.
  const [first, second] = picks[0] === null ? [picks[1], picks[0]] : picks;
  const ready = picks.length === 2;

  function accept() {
    setPairs((prev) => applyPair(prev, first, second));
    setPicks([]);
  }

  const cell = (id) => (
    <Pressable style={[styles.cell, styles.player, picks.includes(id) && styles.selected]} onPress={() => toggle(id)}>
      <Text style={[styles.text, picks.includes(id) && styles.selectedText]} numberOfLines={2}>
        {nameOf(id)}
      </Text>
    </Pressable>
  );

  return (
    <View style={{ flex: 1 }}>
      <Text style={styles.hint}>
        Elige dos jugadores (o un jugador y BYE) y pulsa Aceptar. Quien quede sin oponente recibe AUTOWIN.
      </Text>

      <ScrollView contentContainerStyle={{ paddingHorizontal: spacing.lg }}>
        <View style={styles.table}>
          <View style={[styles.row, styles.header]}>
            <Text style={[styles.cell, styles.num, styles.text]}>Table</Text>
            <Text style={[styles.cell, styles.player, styles.text]}>Player 1</Text>
            <Text style={[styles.cell, styles.player, styles.text]}>Player 2</Text>
          </View>
          {pairs.map((p, i) => (
            <View key={p.aId} style={styles.row}>
              <Text style={[styles.cell, styles.num, styles.text]}>{i + 1}</Text>
              {cell(p.aId)}
              {cell(p.bId)}
            </View>
          ))}
        </View>
      </ScrollView>

      {ready ? (
        <View style={styles.preview}>
          <Text style={styles.previewText}>
            Nuevo pareo: {nameOf(first)} vs {nameOf(second)}
          </Text>
          <Button title="Aceptar" variant="teal" onPress={accept} />
        </View>
      ) : null}

      <View style={styles.actions}>
        <Button title="Cancelar" variant="ghost" onPress={onCancel} style={{ flex: 1 }} />
        <Button title="Guardar cambios" onPress={() => onSave(pairs)} disabled={picks.length > 0} style={{ flex: 1 }} />
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  hint: { color: colors.inkDim, fontSize: 11.5, padding: spacing.lg, paddingBottom: spacing.sm },
  table: { backgroundColor: "#fff", borderWidth: 1, borderColor: "#999" },
  row: { flexDirection: "row", borderBottomWidth: 1, borderBottomColor: "#ccc" },
  header: { backgroundColor: "#f0f0f0" },
  cell: { padding: 10, borderRightWidth: 1, borderRightColor: "#ccc", justifyContent: "center" },
  num: { width: 56 },
  player: { flex: 1 },
  text: { color: "#000", fontSize: 13 },
  selected: { backgroundColor: "#0078d7" },
  selectedText: { color: "#fff" },
  preview: { flexDirection: "row", alignItems: "center", gap: 10, paddingHorizontal: spacing.lg, paddingTop: spacing.md },
  previewText: { flex: 1, color: colors.ink, fontSize: 13, fontWeight: "600" },
  actions: { flexDirection: "row", gap: 10, padding: spacing.lg },
});
