# NoIssueBacklog

Disable [granular issue states](https://github.com/orgs/community/discussions/212151) (client side only)

By default, it swaps "Backlog" for "Open" and "Done" for "Completed." To configure, edit the CONFIG section in the file:

```js
// =================================
//              CONFIG
// =================================
  const config = {
    ...
  };
```

You can:

 - Replace all the granular Open states with just Open
 - Bring back the classic issue close menu
 - Remove the status picker from issue creation
 - Remove the Preview/Feedback footer from issue menus
 - And more!

## Installation

[![InstallwithTampermonkey](https://img.shields.io/badge/Install%20with-Tampermonkey-00485B?style=for-the-badge&logo=tampermonkey&logoColor=white)](https://github.com/Gameknight963/NoIssueBacklog/raw/refs/heads/master/no-issue-backlog.user.js)
