// Lets the shared TextInput tell any KeyboardAwareScrollView that focus moved,
// so switching fields while the keyboard is already open still scrolls.
const listeners = new Set<() => void>();
export const subscribeInputFocus = (fn: () => void) => { listeners.add(fn); return () => { listeners.delete(fn); }; };
export const notifyInputFocused = () => listeners.forEach((fn) => fn());
