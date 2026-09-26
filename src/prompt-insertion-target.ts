// Keep insertion targets local to each persistent workbench, including after blur.
const insertions = new WeakMap<HTMLElement, (tag: string) => void>();
const targets = new WeakMap<HTMLElement, HTMLElement>();

export function rememberPromptTarget(host: HTMLElement) {
  const scope = host.closest<HTMLElement>(".persistent-workbench-view");
  if (!scope) return;
  targets.get(scope)?.classList.remove("is-insertion-target");
  targets.set(scope, host);
  host.classList.add("is-insertion-target");
}

export function registerPromptInsertion(host: HTMLElement, insert: (tag: string) => void) {
  insertions.set(host, insert);
  return () => { insertions.delete(host); };
}

export function insertIntoPrompt(scope: HTMLElement, tag: string): boolean {
  const previous = targets.get(scope);
  const available = (host: HTMLElement) => scope.contains(host) && host.getClientRects().length > 0 && insertions.has(host);
  const host = previous && available(previous) ? previous
    : Array.from(scope.querySelectorAll<HTMLElement>(".left-panel .prompt-cm[data-capsule-prompt]")).find(available);
  if (!host) return false;
  insertions.get(host)!(tag);
  return true;
}
