# Switching the dashboard from mock data to real data

The dashboard and the base-station list ask `src/services/stations/index.js` for data. That file picks one of two sources with the same functions:

| Setting | Source | Data |
|---|---|---|
| `VITE_STATION_DATA_SOURCE=mock` (default) | `mockSource.js` | Sample data |
| `VITE_STATION_DATA_SOURCE=api` | `apiSource.js` | The data provider's service |

The screens do not change when you switch.

## Steps

1. **Get the API details from the provider:** base address, paths, example responses, how to sign in, and the video format.
2. **Set the paths** in `src/services/stations/apiSource.js`. The current ones are placeholders:

   | Data | Request |
   |---|---|
   | All base stations | `GET /stations` |
   | One base station | `GET /stations/{id}` |
   | Cameras | `GET /stations/{id}/cameras` |
   | Alerts | `GET /stations/{id}/alerts` |
   | Detections | `GET /stations/{id}/detections` |
   | Camera or fence nodes | `GET /stations/{id}/nodes?product=vision` or `fence` |
   | Start live video | `POST /stations/{id}/cameras/{cameraId}/stream` |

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
- **Map positions:** the 3D map places markers for illustration only. Real locations need coordinates for each camera and node.
- **Products:** each station must list its products, `vision`, `fence` or both. This decides what is shown.

## What each station shows

| Products | Shown |
|---|---|
| `vision` | Cameras, live streams, detections and camera nodes. Fence data is neither requested nor shown. |
| `fence` | Fence nodes |
| both | Everything, with camera and fence nodes side by side |

## Previewing error screens

In mock mode, use the "Mock data" menu or add `?scenario=` to the address: `partial`, `empty`, `cameras-down`, `fence-down`, `offline` or `down`. The sample data and situations are in `mockSource.js`.
