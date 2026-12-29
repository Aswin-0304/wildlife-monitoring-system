# Switching the dashboard from mock data to real data

The company dashboard, the station dashboard and the base-station list ask `src/services/stations/index.js` for data. That file picks one of two sources with the same functions:

| Setting | Source | Data |
|---|---|---|
| `VITE_STATION_DATA_SOURCE=mock` (default) | `mock/mockSource.js` | Sample data ([how to remove it later](src/services/stations/mock/README.md)) |
| `VITE_STATION_DATA_SOURCE=api` | `apiSource.js` | The data provider's service |

`VITE_STATION_DATA_SOURCE=none` shows "Data not connected yet" instead.

**Before the real launch:** the published site shows sample data for now, marked "Mock data". Switch it to `api` (or `none`), because the SRS forbids sample values in the final product (FR-DSH-005).

The screens do not change when you switch.

## Steps

1. **Get the API details from the provider:** base address, paths, example responses, how to sign in, and the video format.
2. **Set the paths** in `src/services/stations/apiSource.js`. The current ones are placeholders:

   | Data | Request |
   |---|---|
   | Company totals (Executive Admin) | `GET /overview` |
   | Forests the signed-in person may see | `GET /forests` |
   | Alerts in all forests | `GET /alerts` |
   | Events in all forests; an animal sighting also needs `detectionId`, `originalSpecies` and `review`, so it can be confirmed or corrected | `GET /events` |
   | Repairs | `GET /repairs` |
   | All base stations | `GET /stations` |
   | One base station | `GET /stations/{id}` |
   | Cameras | `GET /stations/{id}/cameras` |
   | Alerts | `GET /stations/{id}/alerts` |
   | Detections | `GET /stations/{id}/detections` |
   | Camera or fence nodes | `GET /stations/{id}/nodes?product=vision` or `fence` |
   | Fence power, wire break, sectors, wire position | `GET /stations/{id}/fence` |
   | Start live video | `POST /stations/{id}/cameras/{cameraId}/stream` |
   | Stop live video | `DELETE /stations/{id}/cameras/{cameraId}/stream` |
   | Confirm or correct a detection | `POST /stations/{id}/detections/{detectionId}/review` |
   | Open or update a repair | `POST /repairs`, `PATCH /repairs/{repairId}` |
   | Flag a node to site | `POST /stations/{id}/nodes/{nodeId}/flag` |
   | Devices (new, in service, blocked, removed, replaced) | `GET /devices` |
   | Place a new device in its forest | `POST /devices/{key}/assign` |
   | Block, unblock, remove or replace a device | `PATCH /devices/{key}` |
   | Create or edit a forest | `POST /forests`, `PATCH /forests/{forestId}` |
   | Move a base station to another forest | `PATCH /stations/{id}` |
   | Site settings and their delivery state (pending, applied, failed, queued) | `GET` / `PUT /stations/{id}/settings` |

3. **Match the field names** in `src/services/stations/mappers.js`. The expected shapes are listed at the top of the file. If the provider sends `camera_label` instead of `name`, change only the `raw` side:

   ```js
   name: text(raw.camera_label),
   ```

4. **Create `frontend/.env`:**

   ```
   VITE_STATION_DATA_SOURCE=api
   VITE_STATION_API_URL=https://provider.example/v1
   ```

5. **Restart `npm run dev`**, or rebuild for production. Settings are read at build time. The "Mock data" button disappears in API mode.

To go back, set `VITE_STATION_DATA_SOURCE=mock` and restart.

## Things to agree with the provider

- **Keys and passwords:** never put them in the frontend or in a `VITE_` setting, because anyone can read them in the browser. If the provider needs a key, have the Spring Boot backend call the provider, and point `VITE_STATION_API_URL` at our backend. The ZOVIVE login cookie is sent only to our own backend.
- **Browser access (CORS):** if the browser calls the provider directly, they must allow our website's address.
- **Live video:** the player handles addresses a browser can play directly, such as MP4. RTSP does not work in browsers, and HLS or WebRTC needs a small addition to the player.
- **Map positions:** each station, camera and node needs `location: { lat, lng }`. Anything without one is counted under the map instead of drawn.
- **Map background:** the street map comes from OpenStreetMap and the satellite view from Esri. Agree on a licensed map service before launch. `VITE_MAP_TILES_URL` and `VITE_MAP_TILES_CREDIT` replace the street map.
- **Access:** the server must check each account's role and forests on every request. The screens only hide what a role may not use.
- **Animal boxes:** a camera may send `snapshotBoxes` for its picture, and starting a stream may return `tracks` that move the boxes with the video. Each box is `{ x, y, w, h }`, given as fractions (0 to 1) of the picture's width and height, from the top-left corner, with the species and confidence. Without them, the pictures and video show no boxes. For a real live feed the boxes will likely arrive alongside the video rather than all at once. Agree this with the AI model team (OI-20).
- **Unattended video:** the page stops a stream after 5 minutes. The server should do the same in case the browser closes.
- **Products:** each station must list its products, `vision`, `fence` or both. This decides what is shown.

## What each station shows

| Products | Shown |
|---|---|
| `vision` | Cameras, live streams, detections and camera nodes. Fence data is neither requested nor shown. |
| `fence` | Fence power, sectors and fence nodes |
| both | Everything, with camera and fence nodes side by side |

## Previewing error screens

In mock mode, use the "Mock data" menu or add `?scenario=` to the address: `wire-cut`, `calm`, `partial`, `empty`, `cameras-down`, `fence-down`, `offline` or `down`. The sample data and situations are in `mockSource.js`.
