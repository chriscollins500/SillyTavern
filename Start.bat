@echo off
pushd %~dp0
node src/check-node.js || (pause & popd & exit /b 1)
set NODE_ENV=production
call npm install --no-save --no-audit --no-fund --loglevel=error --no-progress --omit=dev --ignore-scripts
if errorlevel 1 (pause & popd & exit /b 1)
node server.js %*
pause
popd
