// ==UserScript==
// @name         NoIssueBacklog
// @namespace    no-issue-backlog
// @version      1.0.0
// @description  Restore classic GitHub issue status labels and optionally simplify status menus.
// @match        https://github.com/*
// @grant        none
// @run-at       document-idle
// @author       gameknight963
// ==/UserScript==

(() => {
  'use strict';
  
// =================================
//              CONFIG
// =================================

  const config = {
    // Show Backlog as Open.
    renameBacklogToOpen: true,
    // Show Done as Completed.
    renameDoneToCompleted: true,
    // Use Open and its icon for all four open states in issue badges and lists.
    collapseOpenStatuses: false, 
    // Show Open, Completed, Not Planned, and Duplicate.
    simplifyCloseMenu: false,
    // Use the pre-preview close dropdown. Takes precedence over simplifyCloseMenu.
    classicCloseMenu: false, 
    // Hide granular open-state actions in the header menu.
    simplifyHeaderStatusMenu: false, 
    // Make the issue header badge display-only.
    disableHeaderStatusDropdown: false, 
      // Hide the status dropdown beside the new issue title.
    hideNewIssueStatusPicker: false, 
    // Hide the Preview / Give feedback footer in status menus.
    hideStatusPreviewFeedback: false,
  };

  const badgeSelector = '[data-testid="header-state"][data-component="StateLabel"]';
  const listIconSelector = 'li [class*="leadingElement__"] svg.octicon[role="img"][aria-label]';
  const otherOpenStatuses = new Set(['Todo', 'In progress', 'In review']);
  const closeMenuTrigger = '[data-testid="markdown-editor-footer"] [data-telemetry-action="issues.lifecycle.open_state_menu"]';
  const headerMenuTrigger = 'button, [role="button"][aria-haspopup]';
  const staticBadgeTrigger = 'data-no-issue-backlog-static';
  const actionList = '[data-component="ActionList"]';
  const menuSelector = `${actionList}, [role="menu"], [role="listbox"]`;
  const actionSelector = '[data-component="ActionList.Item"], [data-telemetry-action="issues.lifecycle.select_status"], [role="menuitem"], [role="menuitemradio"], [role="menuitemcheckbox"], [role="option"]';
  const actionLabel = '[data-component="ActionList.Item.Label"]';
  const hiddenAction = 'data-no-issue-backlog-hidden';
  const classicList = 'data-no-issue-backlog-classic';
  const compactList = 'data-no-issue-backlog-compact';
  const classicDescription = 'data-no-issue-backlog-description';
  const createStatusTrigger = 'button[data-telemetry-action="issues.create.open_status_menu"]';
  const createStatusAction = '[data-telemetry-action="issues.create.select_status"]';
  const classicReasons = {
    Done: { label: 'Close as completed', description: 'Done, closed, fixed, resolved' },
    'Not planned': { label: 'Close as not planned', description: "Won't fix, can't repro, stale" },
    Duplicate: { label: 'Close as duplicate', description: 'Duplicate of another issue' },
  };
  const restoredIcon = 'data-no-issue-backlog-icon';
  const openIcon = '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 16 16"><path d="M8 9.5a1.5 1.5 0 1 0 0-3 1.5 1.5 0 0 0 0 3Z"/><path d="M8 0a8 8 0 1 1 0 16A8 8 0 0 1 8 0ZM1.5 8a6.5 6.5 0 1 0 13 0 6.5 6.5 0 0 0-13 0Z"/></svg>';
  const originalLabels = new WeakMap();

  const style = document.createElement('style');
  style.textContent = `
    [${hiddenAction}] { display: none !important; }
    [${staticBadgeTrigger}] {
      cursor: default !important;
    }
    [${staticBadgeTrigger}] [data-component="trailingAction"],
    [${staticBadgeTrigger}] svg:is(.octicon-triangle-down, .octicon-chevron-down) {
      display: none !important;
    }
    [${compactList}] [data-component="GroupHeadingWrap"],
    [${compactList}] [data-component="ActionList.GroupHeading"],
    [${compactList}] [data-component="ActionList.Divider"],
    [${compactList}] [data-component="ActionList.Group"]:has([${hiddenAction}]):not(:has(:is(${actionSelector}):not([${hiddenAction}]))) {
      display: none !important;
    }
    [${compactList}] [data-component="ActionList.Group"]:not(:first-child) {
      margin-block-start: 0;
    }
    [${classicList}] ${actionLabel}:has(> [${classicDescription}]) {
      font-weight: 600;
    }
    [${classicDescription}] {
      display: block;
      margin-top: 2px;
      color: var(--fgColor-muted, var(--color-fg-muted));
      font-size: var(--text-body-size-small, 12px);
      font-weight: 400;
    }
    ${badgeSelector}[${restoredIcon}] {
      background-color: var(--bgColor-open-emphasis, var(--color-open-emphasis)) !important;
      box-shadow: var(--boxShadow-thin) var(--borderColor-open-emphasis) !important;
      color: var(--fgColor-onEmphasis, white) !important;
    }
    svg[${restoredIcon}] {
      background-color: currentColor;
      mask: url("data:image/svg+xml,${encodeURIComponent(openIcon)}") center / contain no-repeat;
    }
    svg[${restoredIcon}] > * {
      visibility: hidden;
    }
  `;
  if (config.hideNewIssueStatusPicker) {
    style.textContent += `
      ${createStatusTrigger},
      [data-component="ActionMenu.Overlay"]:has(${createStatusAction}) {
        display: none !important;
      }
      div:has(> ${createStatusTrigger}) [data-component="TextInput"]:has(input[aria-label="Add a title"]) {
        border-start-start-radius: var(--borderRadius-medium, 6px);
        border-end-start-radius: var(--borderRadius-medium, 6px);
      }
    `;
  }
  if (config.hideStatusPreviewFeedback) {
    style.textContent += `
      div:has(> ${actionList}[aria-label="Preview feedback"]) {
        display: none !important;
      }
    `;
  }
  document.head.append(style);

  function displayStatus(status) {
    if (status === 'Done' && config.renameDoneToCompleted) return 'Completed';
    if (status === 'Backlog' && (config.renameBacklogToOpen || config.collapseOpenStatuses)) return 'Open';
    if (config.collapseOpenStatuses && otherOpenStatuses.has(status)) return 'Open';
    return status;
  }

  function updateBadges() {
    for (const badge of document.querySelectorAll(badgeSelector)) {
      if (config.disableHeaderStatusDropdown) {
        const trigger = badge.closest(headerMenuTrigger);
        if (trigger) {
          trigger.setAttribute(staticBadgeTrigger, '');
          trigger.inert = true;
        }
      }
      const label = badge.querySelector(':scope > span');
      const icon = badge.querySelector(':scope > svg');
      const node = label?.firstChild;
      if (!icon || !node || node.nodeType !== Node.TEXT_NODE || node.nextSibling) continue;

      const current = node.data.trim();
      const previous = originalLabels.get(node);
      const original = current === previous?.display ? previous.original : current;
      const collapseIcon = config.collapseOpenStatuses && otherOpenStatuses.has(original);
      const display = displayStatus(original);

      if (display === original) {
        originalLabels.delete(node);
      } else {
        originalLabels.set(node, { original, display });
      }

      if (current !== display) node.data = display;
      badge.toggleAttribute(restoredIcon, collapseIcon);
      icon.toggleAttribute(restoredIcon, collapseIcon);
    }
  }

  function updateListIcons() {
    for (const icon of document.querySelectorAll(listIconSelector)) {
      const current = icon.getAttribute('aria-label');
      const previous = originalLabels.get(icon);
      const original = current === previous?.display ? previous.original : current;
      const display = displayStatus(original);
      if (display === original) {
        originalLabels.delete(icon);
      } else {
        originalLabels.set(icon, { original, display });
      }
      if (display !== current) icon.setAttribute('aria-label', display);
      icon.toggleAttribute(restoredIcon, config.collapseOpenStatuses && otherOpenStatuses.has(original));
    }
  }

  function updateCreateStatusPicker() {
    if (config.hideNewIssueStatusPicker || displayStatus('Backlog') !== 'Open') return;

    for (const label of document.querySelectorAll(`${createStatusAction} ${actionLabel}`)) {
      const text = label.firstChild;
      if (text?.nodeType === Node.TEXT_NODE && text.data.trim() === 'Backlog') text.data = 'Open';
    }

    for (const trigger of document.querySelectorAll(createStatusTrigger)) {
      const tooltip = document.getElementById(trigger.getAttribute('aria-labelledby'));
      const text = tooltip?.firstChild;
      if (tooltip?.dataset.component === 'Tooltip' && text?.nodeType === Node.TEXT_NODE && text.data.trim() === 'Status: Backlog') {
        text.data = 'Status: Open';
      }
    }
  }

  function footerActionLabel(trigger) {
    const group = trigger?.closest('[data-component="ButtonGroup"]');
    return group?.querySelector('button [data-component="text"]');
  }

  function updateFooterAction() {
    const label = footerActionLabel(document.querySelector(closeMenuTrigger));
    const node = label?.firstChild;
    if (node?.nodeType !== Node.TEXT_NODE || node.nextSibling) return;

    const match = /^Reopen as backlog( with comment)?$/i.exec(node.data.trim());
    if (match) node.data = match[1] ? 'Reopen with comment' : 'Reopen issue';
  }

  function statusActions(menu) {
    const actions = new Map();
    for (const item of menu.querySelectorAll(actionSelector)) {
      if (item.closest(menuSelector) !== menu) continue;
      const walker = document.createTreeWalker(item.querySelector(actionLabel) ?? item, NodeFilter.SHOW_TEXT);
      while (walker.nextNode()) {
        const label = walker.currentNode;
        const text = label.data.trim();
        const previous = originalLabels.get(label);
        const status = previous?.display === text ? previous.original : text;
        if (['Backlog', 'Done', 'Not planned', 'Duplicate'].includes(status) || otherOpenStatuses.has(status)) {
          actions.set(status, { item, label });
          break;
        }
      }
    }
    return actions;
  }

  function updateMenus() {
    const header = document.querySelector(badgeSelector);
    if (!header) return;

    const footer = document.querySelector(`${closeMenuTrigger}[aria-expanded="true"]`);
    const opening = footer
      ? /^Reopen\b/i.test((footerActionLabel(footer) ?? footer.closest('[data-component="ButtonGroup"]'))?.textContent.trim() ?? '')
      : /^issueClosed/.test(header.dataset.status ?? '')
        || /^(Completed|Closed\b.*|Done|Not planned|Duplicate)$/.test(header.textContent.trim());
    const classic = Boolean(footer && config.classicCloseMenu && !opening);
    const simplify = footer
      ? config.simplifyCloseMenu && !config.classicCloseMenu
      : config.simplifyHeaderStatusMenu;

    for (const menu of document.querySelectorAll(menuSelector)) {
      if (menu.closest('[hidden], [aria-hidden="true"]')) continue;
      const actions = statusActions(menu);
      // The footer can use a different item component. Require the full set of
      // open statuses when the items don't carry the issue lifecycle action.
      const hasLifecycleItems = menu.querySelector('[data-telemetry-action="issues.lifecycle.select_status"]');
      if (!hasLifecycleItems && !['Backlog', 'Todo', 'In progress', 'In review'].every(status => actions.has(status))) continue;
      if (!opening && !actions.has('Done') && !actions.has('Not planned')) continue;
      menu.toggleAttribute(classicList, classic);
      menu.toggleAttribute(compactList, classic || simplify);

      for (const [status, { item, label }] of actions) {
        const reason = classic ? classicReasons[status] : undefined;
        const hide = classic
          ? !reason
          : simplify && (otherOpenStatuses.has(status) || (!footer && !opening && status === 'Backlog'));
        item.toggleAttribute(hiddenAction, hide);
        let display = status;
        if (simplify && (status === 'Done' || status === 'Backlog')) display = displayStatus(status);
        if (simplify && footer && status === 'Not planned') display = 'Not Planned';
        if (reason) display = reason.label;
        if (display === status) {
          originalLabels.delete(label);
        } else {
          originalLabels.set(label, { original: status, display });
        }
        if (label.data.trim() !== display) label.data = display;

        const description = item.querySelector(`[${classicDescription}]`);
        if (reason && !description) {
          const hint = document.createElement('span');
          hint.setAttribute(classicDescription, '');
          hint.textContent = reason.description;
          label.after(hint);
        } else if (!reason) {
          description?.remove();
        }
      }
    }
  }

  function update() {
    updateBadges();
    if (config.renameBacklogToOpen || config.renameDoneToCompleted || config.collapseOpenStatuses) updateListIcons();
    updateCreateStatusPicker();
    if (config.classicCloseMenu || config.simplifyCloseMenu) updateFooterAction();
    if (config.classicCloseMenu || config.simplifyCloseMenu || config.simplifyHeaderStatusMenu) updateMenus();
  }

  let frame = null;
  new MutationObserver(() => {
    if (frame !== null) return;
    frame = requestAnimationFrame(() => {
      frame = null;
      update();
    });
  }).observe(document.body, {
    childList: true,
    subtree: true,
    characterData: true,
    attributeFilter: ['aria-expanded', 'aria-hidden', 'aria-label', 'hidden'],
  });

  update();
})();
