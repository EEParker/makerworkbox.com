// Snapshot only completed edits, keeping the history private to the current tab.
export function layoutHistory() {
  const back = [],
    next = [];
  let current, group;
  function remember(stack, entry) {
    stack.push(entry);
    if (stack.length > 50) stack.shift();
  }
  return {
    get undo() {
      return !!back.length;
    },
    get redo() {
      return !!next.length;
    },
    reset() {
      back.length = next.length = 0;
      current = group = undefined;
    },
    relink(previous, updated) {
      // Lid and insert edits belong to Cases. Walking the placement history must
      // never roll the linked case back to an older design.
      if (!previous || previous === updated) return;
      const needle = JSON.stringify(previous);
      for (const entry of [current, ...back, ...next]) {
        if (!entry?.json.includes(needle)) continue;
        const plan = JSON.parse(entry.json);
        if (plan.caseQuery === previous) {
          plan.caseQuery = updated;
          entry.json = JSON.stringify(plan);
        }
      }
    },
    record(json, index, edit) {
      if (!current || current.json === json) {
        current = { json, index };
        if (!edit) group = undefined;
        return;
      }
      if (!edit || group !== edit) remember(back, current);
      current = { json, index };
      group = edit;
      next.length = 0;
    },
    move(redo) {
      const from = redo ? next : back;
      if (!from.length) return;
      remember(redo ? back : next, current);
      current = from.pop();
      group = undefined;
      return { plan: JSON.parse(current.json), selected: current.index };
    },
  };
}
