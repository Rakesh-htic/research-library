// Tiny event bus: "the user opened / read / edited this paper". Modules emit; the Recent module listens.
// Nothing here is stored in the database or its history.
export type Activity = 'opened' | 'read' | 'edited';
type Fn = (pid: string, kind: Activity) => void;
const fns = new Set<Fn>();
export const activity = {
  emit(pid: string, kind: Activity) {
    if (pid) fns.forEach(f => f(pid, kind));
  },
  on(fn: Fn): () => void {
    fns.add(fn);
    return () => fns.delete(fn);
  },
};
