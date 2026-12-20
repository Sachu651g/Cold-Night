# Spatial build verification · Dec 19, 2026

The Java handler, Maven configuration, frontend API layer and AWS SAM template are unchanged from the tested motion build. Before adding the software renderer, the Java/DynamoDB Local API suite passed 10/10 fresh races and the first four browser workflow checks passed. The subsequent automated rerun was not a clean end-to-end run, so do not claim six automated browser tests passed.

The final software-rendered review build was exercised in the shared browser: the Overview and Pickups chapters showed different perspectives of the same models; opening a sample and running both claims returned HTTP 200/409; the subsequent read confirmed the winner; marking the delivery produced Handoff complete and the saved Delivery confirmed timeline entry. The production build passed. No AWS cloud endpoint was deployed or tested. The preview's live data is fictional and in-memory.

Desktop Chrome/Edge with WebGL 2 uses Three.js by default. The software renderer is a Canvas 2D projection of the same geometry and camera, not a recording. It is lighter and visually simpler than the WebGL version. Both leave the claim decision to the Java API and database.
