C# Naming Review
================

Start: double-click NamingReview.exe (NamingReview on Linux/macOS). A console
window shows the server log and the app opens in your default browser at
http://127.0.0.1:3000 (set the PORT environment variable to use another port,
or NO_BROWSER=1 to not open a browser).

Stop: close the console window, or press Ctrl+C in it.

Requirements:
- A web browser.
- Git and the .NET 10 SDK (https://dot.net), unless this folder contains the
  "dotnet" and "git" folders (the "-full" package). A bundled .NET SDK is
  always used; a bundled Git only when no Git is installed.

Keep the files together: NamingReview.exe needs the app and analyzer folders
next to it.

C# Naming Review is licensed under the MIT License (LICENSE.txt). Source code,
documentation and issues: https://github.com/wvanderp/name-review

Third-party software in this package keeps its own license: Node.js (MIT,
built into NamingReview.exe), Next.js and React (MIT, app/), Roslyn (MIT,
analyzer/) and, in the -full package, the .NET SDK (MIT, dotnet/) and Git for
Windows / MinGit (GPLv2, git/; source at https://github.com/git-for-windows/git).
