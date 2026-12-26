# Sample data

Everything in this folder is sample data for development. It is used only when `VITE_STATION_DATA_SOURCE` is `mock` (the default for now).

| File | Contents |
|---|---|
| `mockSource.js` | The sample service: the same functions as `../apiSource.js` |
| `mockStore.js` | Sample forests and devices, and the changes people make to them in their own browser |

**Removing it, once the real station service works**

1. Set `VITE_STATION_DATA_SOURCE=api` everywhere and test every page.
2. In `../index.js`, remove the `mock` entry and its import. In `components/station/ConsoleShell.jsx`, remove the "Mock data" menu and its import.
3. Delete this folder.

**Do not delete the media with it.** The tiger video is in `public/videos/` and the wildlife pictures are in `public/images/wildlife/`. They are project assets, not sample data.
