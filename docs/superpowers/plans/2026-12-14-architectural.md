# Architectural subway explorer

Keep the existing static Three.js build. Test against the bundled station and route geometry.

1. Add route filtering, ordered stop profiles and station grouping in src/atlas.js. Test aliases, depth ordering and branch exclusion in test/atlas.test.js.
2. Wire the line picker and depth profile into index.html, src/main.js and src/style.css. Frame the line, isolate its geometry and restore the complete map on exit.
3. Use src/platforms.js for detailed rails and a separate street reference grid for isolated station sections. Open Times Square directly, switch levels and return to the previous view. Keep estimated depths labeled.
4. Run node --test and npm run build. Exercise navigation, reduced motion and the standalone HTML preview.
