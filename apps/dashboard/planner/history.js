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
