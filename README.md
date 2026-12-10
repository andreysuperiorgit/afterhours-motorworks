# Afterhours Motor Works

[Explore the factory](https://andreysuperiorgit.github.io/afterhours-motorworks/)

An interactive night-shift car factory. Orbit the production floor, follow a body through welding, paint and optical inspection, then examine the finished car. The scene, 3D model, textures, fonts and Three.js libraries are served locally by the site.

## Run locally

From the repository root, run `python3 -m http.server 8000 --directory dist` and open <http://localhost:8000>. Use a browser with WebGL enabled. Asset credits are in the site's information panel.

## Publish an update

GitHub Pages serves the root of the `gh-pages` branch. After committing changes on `main`, run `git subtree push --prefix=dist origin gh-pages`.
