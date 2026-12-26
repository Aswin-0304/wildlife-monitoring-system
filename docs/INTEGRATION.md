# Open integration points

The frontend is ready for these. Each one needs work on the server.

| Point | What the frontend does today | What is needed |
|---|---|---|
| Station data | Shows sample data | The station service described in `frontend/DATA_SOURCE.md`, then `VITE_STATION_DATA_SOURCE=api` |
| Confirm and Wrong species | Calls `POST /stations/{id}/detections/{detectionId}/review`. With sample data the result stays in the browser | Store the original species, the corrected species, the result, the person and the time |
| Who may correct a species | Shows the buttons to the Executive Admin and the Forest Admin only | The same rule on the server |
| Species reviews page | Not in this branch | Server routes for review history |
| Live video | Plays files a browser can open, such as MP4 | A video address in a format browsers can play |
| Map background | OpenStreetMap and Esri | A licensed map service before launch |

Sample data must be switched off before the real launch. See `frontend/src/services/stations/mock/README.md`.
