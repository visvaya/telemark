// The unit tests read the Polish texts. The game sets the texts of a language before its first screen (src/main.tsx),
// so a test run sets them too. Loaded for every test through `setupFiles` in vite.config.ts.
import { messages } from "../text/locales/pl";
import { rooms } from "../text/rooms/pl";
import { setRoomsTexts, setTexts } from "../text/ui-text";

setTexts("pl", messages);
setRoomsTexts(rooms);
