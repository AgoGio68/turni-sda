# Graph Report - turni-sda  (2026-11-30)

## Corpus Check
- Corpus is ~18,282 words - fits in a single context window. You may not need a graph.

## Summary
- 200 nodes · 381 edges · 11 communities (8 shown, 3 thin omitted)
- Extraction: 100% EXTRACTED · 0% INFERRED · 0% AMBIGUOUS
- Token cost: 0 input · 0 output

## Community Hubs (Navigation)
- Community 0
- Community 1
- Community 2
- Community 3
- Community 4
- Community 5
- Community 6
- Community 7

## God Nodes (most connected - your core abstractions)
1. `App()` - 33 edges
2. `compilerOptions` - 13 edges
3. `UserProfile` - 12 edges
4. `react` - 9 edges
5. `CoordinatorViewProps` - 9 edges
6. `CoordinatorView()` - 9 edges
7. `NotificationRecord` - 9 edges
8. `lucide-react` - 8 edges
9. `ShiftItem` - 8 edges
10. `LoginScreen()` - 7 edges

## Surprising Connections (you probably didn't know these)
- `BlockingAlertModalProps` --references--> `NotificationRecord`  [EXTRACTED]
  src/components/BlockingAlertModal.tsx → src/lib/types.ts
- `LoginScreenProps` --references--> `UserProfile`  [EXTRACTED]
  src/components/LoginScreen.tsx → src/lib/types.ts
- `App()` --calls--> `BlockingAlertModal()`  [EXTRACTED]
  src/App.tsx → src/components/BlockingAlertModal.tsx
- `App()` --calls--> `LoginScreen()`  [EXTRACTED]
  src/App.tsx → src/components/LoginScreen.tsx
- `App()` --calls--> `VolunteerView()`  [EXTRACTED]
  src/App.tsx → src/components/VolunteerView.tsx

## Import Cycles
- None detected.

## Communities (11 total, 3 thin omitted)

### Community 0 - "Community 0"
Cohesion: 0.07
Nodes (29): adminAuth, crypto, db, { getAuth }, { getFirestore, FieldValue }, { getMessaging }, getShiftIso(), { initializeApp } (+21 more)

### Community 1 - "Community 1"
Cohesion: 0.14
Nodes (29): CoordinatorViewProps, TEAM_BADGE, VolunteerViewProps, findUnavailabilityForShift(), getShiftIsoDate(), MONTHS_IT, buildOperationalWeek(), emptyCrew() (+21 more)

### Community 2 - "Community 2"
Cohesion: 0.09
Nodes (25): devDependencies, tailwindcss@^4.0.9, @tailwindcss/vite@^4.0.9, @types/react@^19.0.10, @types/react-dom@^19.0.4, typescript@~5.7.2, vite@^6.2.0, @vitejs/plugin-react@^4.3.4 (+17 more)

### Community 3 - "Community 3"
Cohesion: 0.12
Nodes (22): firebase@^11.4.0, firebase, handleSetManagerRole(), PushSetupBanner(), handleEnable(), handleTestPush(), PushSetupBannerProps, VolunteerView() (+14 more)

### Community 4 - "Community 4"
Cohesion: 0.12
Nodes (17): App(), createFirestoreNotification(), handleAcknowledge(), handleAddUnavailability(), handleAssignOrReplace(), handleMoveVolunteer(), handleRemoveUnavailability(), handleResetAllShifts() (+9 more)

### Community 5 - "Community 5"
Cohesion: 0.15
Nodes (14): react, LoginScreen(), handleBadgeLogin(), handleRespPasswordLogin(), handleSendLink(), LoginScreenProps, Theme, ThemeContext (+6 more)

### Community 6 - "Community 6"
Cohesion: 0.13
Nodes (14): compilerOptions, allowImportingTsExtensions, isolatedModules, jsx, lib, module, moduleDetection, moduleResolution (+6 more)

### Community 7 - "Community 7"
Cohesion: 0.22
Nodes (8): dependencies, lucide-react@^0.475.0, react@^19.0.0, react-dom@^19.0.0, lucide-react, react-dom, BlockingAlertModal(), BlockingAlertModalProps

## Knowledge Gaps
- **3 thin communities (<3 nodes) omitted from report** — run `graphify query` to explore isolated nodes.

## Suggested Questions
_Questions this graph is uniquely positioned to answer:_

- **Why does `App()` connect `Community 4` to `Community 3`, `Community 5`, `Community 7`?**
  _High betweenness centrality (0.107) - this node is a cross-community bridge._
- **Should `Community 0` be split into smaller, more focused modules?**
  _Cohesion score 0.06666666666666667 - nodes in this community are weakly interconnected._
- **Why does `react` connect `Community 5` to `Community 1`, `Community 2`, `Community 3`, `Community 7`?**
  _High betweenness centrality (0.078) - this node is a cross-community bridge._
- **Should `Community 1` be split into smaller, more focused modules?**
  _Cohesion score 0.13781512605042018 - nodes in this community are weakly interconnected._
- **Why does `lucide-react` connect `Community 7` to `Community 1`, `Community 2`, `Community 3`, `Community 5`?**
  _High betweenness centrality (0.065) - this node is a cross-community bridge._
- **Should `Community 2` be split into smaller, more focused modules?**
  _Cohesion score 0.08735632183908046 - nodes in this community are weakly interconnected._
- **Should `Community 3` be split into smaller, more focused modules?**
  _Cohesion score 0.11904761904761904 - nodes in this community are weakly interconnected._