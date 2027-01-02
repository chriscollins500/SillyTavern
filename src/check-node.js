if (!('Deno' in globalThis) && Number.parseInt(process.versions.node, 10) < 24) {
    console.error(`SillyTavern requires Node.js 24 or newer. Found ${process.version}. Install Node.js 26 LTS from https://nodejs.org/`);
    process.exit(1);
}
