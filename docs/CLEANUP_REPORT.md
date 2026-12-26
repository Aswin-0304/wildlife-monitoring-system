# Clean-up report, 26 December 2026

Working commit before the clean-up: `d62ae28`. It is kept on a local recovery branch, with a full copy of the Git history.

## In this repository

**Moved**

| From | To | Why |
|---|---|---|
| `frontend/src/services/stations/mockSource.js`, `mockStore.js` | `frontend/src/services/stations/mock/` | Sample data is now separate from real code |
| `frontend/public/images/mock/` (3 wildlife pictures) | `frontend/public/images/wildlife/` | They are project media and stay when the sample data goes |

**Added:** `docs/INTEGRATION.md`, `docs/CLEANUP_REPORT.md`, `frontend/src/services/stations/mock/README.md`, and new README sections.

**Deleted:** nothing.

**Unchanged:** `backend/`, `database/`, the station desktop app settings and the release workflow.

## Sample data

| Item | Status |
|---|---|
| Sample forests, stations, cameras, alerts, detections, repairs, devices | Kept and isolated in `mock/`. The pages still need them until the real station service works |
| "Mock data" menu | Kept, shown only in sample mode |
| Tiger video `frontend/public/videos/tiger-forest-prototype.mp4` | **Kept** |
| Wildlife pictures | **Kept** in `images/wildlife/` |
| Accounts, settings, audit log | No sample data; they use the real backend |

## On the owner's computer (not part of this repository)

| Action | What | Size |
|---|---|---|
| Deleted | Old build outputs of ten working copies and the test builds | 1.44 GB |
| Deleted | Duplicate packages (`node_modules`) of four finished copies | 0.40 GB |
| Deleted | Raw video frames of one replaced animation version; its videos are kept | 0.65 GB |
| Deleted | Temporary browser cache of the review tool | 0.40 GB |
| Archived | Five old Phase 5 script files and two empty package files | small |
| Copied | Approved character, earlier versions, textures, references and tiger video into one `ZOVIVE` folder with checksums | 1.7 GB |

In total 31,891 files (2.88 GB) were deleted. Builds and packages can be made again with `npm install` and `npm run build`. No Blender file, model, texture, reference, animation or report was deleted.

## Kept on purpose

- Working folders of the character stages: scripts and Blender files use their fixed paths.
- All Blender backups and earlier versions.
- Copies with unfinished work.
- Packages used by the animation test tools.
- Pictures in `frontend/public/images/` that no page uses today.
