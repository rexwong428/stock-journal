// UI strings: en + zh-Hant (source of truth). zh-Hans is derived automatically
// via toSimplified() — never hand-write Simplified strings here.
// zh-Hant must be written/standard Chinese (書面語), never colloquial Cantonese.

export type Language = "en" | "zh-Hant" | "zh-Hans";

export interface TranslationEntry {
  en: string;
  zh: string; // zh-Hant
}

export const translations = {
  // Nav / layout
  "nav.dashboard": { en: "Dashboard", zh: "總覽" },
  "nav.trades": { en: "Records", zh: "記錄" },
  "nav.tools": { en: "Tools", zh: "工具" },
  "nav.settings": { en: "Settings", zh: "設定" },
  "nav.signOut": { en: "Sign out", zh: "登出" },

  // Auth
  "auth.signInTitle": { en: "Sign in", zh: "登入" },
  "auth.signUpTitle": { en: "Create account", zh: "建立帳戶" },
  "auth.email": { en: "Email", zh: "電郵" },
  "auth.password": { en: "Password", zh: "密碼" },
  "auth.displayName": { en: "Display name", zh: "顯示名稱" },
  "auth.inviteCode": { en: "Invite code", zh: "邀請碼" },
  "auth.signIn": { en: "Sign in", zh: "登入" },
  "auth.signUp": { en: "Sign up", zh: "註冊" },
  "auth.needAccount": { en: "No account? Sign up", zh: "沒有帳戶？註冊" },
  "auth.haveAccount": { en: "Have an account? Sign in", zh: "已有帳戶？登入" },
  "auth.invalidCredentials": { en: "Incorrect email or password", zh: "電郵或密碼錯誤" },
  "auth.invalidInvite": { en: "Invalid invite code", zh: "邀請碼無效" },
  "auth.checkEmail": { en: "Check your email to confirm your account", zh: "請查看電郵以確認帳戶" },
  "auth.error": { en: "Something went wrong. Please try again.", zh: "發生錯誤，請稍後再試。" },
  "auth.tagline": { en: "A focused journal for US stock traders", zh: "為美股交易者而設的交易日誌" },

  // Dashboard
  "dash.title": { en: "Dashboard", zh: "總覽" },
  "dash.trades": { en: "Closed trades", zh: "已平倉交易" },
  "dash.openTrades": { en: "Open positions", zh: "持倉中" },
  "dash.winRate": { en: "Win rate", zh: "勝率" },
  "dash.avgWinR": { en: "Avg win (R)", zh: "平均盈利（R）" },
  "dash.avgLossR": { en: "Avg loss (R)", zh: "平均虧損（R）" },
  "dash.avgWin": { en: "Avg win ($)", zh: "平均盈利（$）" },
  "dash.avgLoss": { en: "Avg loss ($)", zh: "平均虧損（$）" },
  "dash.expectancy": { en: "Expectancy (R)", zh: "期望值（R）" },
  "dash.profitFactor": { en: "Profit factor", zh: "獲利因子" },
  "dash.totalPnl": { en: "Total P/L", zh: "總損益" },
  "dash.cumulativePnl": { en: "Cumulative realized P/L", zh: "累計已實現損益" },
  "dash.recentTrades": { en: "Recent trades", zh: "最近交易" },
  "dash.noTrades": { en: "No trades yet — add your first trade to get started.", zh: "尚未有交易記錄——新增第一筆交易即可開始。" },
  "dash.viewAll": { en: "View all", zh: "查看全部" },

  // Quarterly performance
  "quarter.title": { en: "Quarterly performance", zh: "季度表現" },
  "quarter.trades": { en: "Trades", zh: "交易數" },
  "quarter.winRate": { en: "Win %", zh: "勝率" },
  "quarter.avgWinR": { en: "Avg Win R", zh: "平均盈利 R" },
  "quarter.avgWinUsd": { en: "Avg Win $", zh: "平均盈利 $" },
  "quarter.avgLossR": { en: "Avg Lose R", zh: "平均虧損 R" },
  "quarter.avgLossUsd": { en: "Avg Lose $", zh: "平均虧損 $" },
  "quarter.pnl": { en: "P/L $", zh: "損益 $" },

  // Account overview
  "overview.title": { en: "Account overview", zh: "帳戶概覽" },
  "overview.capital": { en: "Capital", zh: "本金" },
  "overview.ytdPnl": { en: "YTD P/L", zh: "YTD 損益" },
  "overview.cash": { en: "Cash", zh: "現金" },
  "overview.positionsCost": { en: "Positions (cost)", zh: "持倉（成本）" },
  "overview.pdd": { en: "PDD (all stops hit)", zh: "PDD（全部止損時）" },
  "overview.expectancyUsd": { en: "Expectancy ($/trade)", zh: "期望值（每筆 $）" },
  "overview.costBasisNote": {
    en: "No live quotes yet — positions carried at entry cost",
    zh: "尚未接入即時報價——持倉以成本價計算",
  },
  "overview.setCapital": {
    en: "Set your capital in Settings to enable this panel",
    zh: "請先在設定輸入本金以啟用此面板",
  },
  "overview.goSettings": { en: "Open Settings", zh: "前往設定" },
  "overview.noStopSuffix": {
    en: "open position(s) without a stop — excluded from PDD",
    zh: "個持倉未設止損——不計入 PDD",
  },

  // 1R position sizing
  "sizing.title": { en: "1R Position Sizing", zh: "1R 倉位計算" },
  "sizing.sl": { en: "SL price", zh: "止損價" },
  "sizing.riskPct": { en: "Risk %", zh: "風險 %" },
  "sizing.shares": { en: "Position (shares)", zh: "倉位（股數）" },
  "sizing.riskPerShare": { en: "Risk / share", zh: "每股風險" },
  "sizing.riskUsd": { en: "Risk $", zh: "風險 $" },
  "sizing.cost": { en: "Cost", zh: "成本" },
  "sizing.ofCapital": { en: "of capital", zh: "佔本金" },

  // Charts
  "charts.navChange": { en: "NAV Change %", zh: "NAV 變化 %" },
  "charts.cash": { en: "Cash", zh: "現金" },

  // Trades
  "trades.title": { en: "Records", zh: "記錄" },
  "trades.add": { en: "Add trade", zh: "新增交易" },
  "trades.edit": { en: "Edit trade", zh: "編輯交易" },
  "trades.delete": { en: "Delete trade", zh: "刪除交易" },
  "trades.deleteConfirm": { en: "Delete this trade? This cannot be undone.", zh: "確定刪除此交易？此操作無法復原。" },
  "trades.all": { en: "All", zh: "全部" },
  "trades.open": { en: "Open", zh: "持倉中" },
  "trades.closed": { en: "Closed", zh: "已平倉" },
  "trades.search": { en: "Search symbol…", zh: "搜尋代號…" },
  "trades.empty": { en: "No trades found", zh: "沒有符合的交易" },
  "trades.saved": { en: "Trade saved", zh: "交易已儲存" },
  "trades.deleted": { en: "Trade deleted", zh: "交易已刪除" },

  // Trade fields
  "trade.symbol": { en: "Symbol", zh: "代號" },
  "trade.direction": { en: "Direction", zh: "方向" },
  "trade.long": { en: "Long", zh: "做多" },
  "trade.short": { en: "Short", zh: "做空" },
  "trade.status": { en: "Status", zh: "狀態" },
  "trade.strategy": { en: "Strategy", zh: "策略" },
  "trade.sector": { en: "Sector", zh: "板塊" },
  "trade.account": { en: "Account", zh: "帳戶" },
  "trade.entryDate": { en: "Entry date", zh: "入場日期" },
  "trade.entryPrice": { en: "Entry price", zh: "入場價" },
  "trade.quantity": { en: "Quantity", zh: "股數" },
  "trade.initialStop": { en: "Initial stop", zh: "初始止損" },
  "trade.initialTarget": { en: "Initial target", zh: "初始目標價" },
  "trade.trailingStop": { en: "Trailing stop", zh: "移動止損" },
  "trade.exitDate": { en: "Exit date", zh: "離場日期" },
  "trade.exitPrice": { en: "Exit price", zh: "離場價" },
  "trade.commission": { en: "Commission", zh: "佣金" },
  "trade.riskAmount": { en: "Risk $", zh: "風險金額" },
  "trade.riskPct": { en: "Risk %", zh: "風險 %" },
  "trade.pnl": { en: "P/L", zh: "損益" },
  "trade.pnlPct": { en: "P/L %", zh: "損益 %" },
  "trade.pnlR": { en: "P/L (R)", zh: "損益（R）" },
  "trade.marketPrice": { en: "Market price", zh: "市價" },
  "trade.days": { en: "Days", zh: "持倉日數" },
  "trade.notes": { en: "Notes", zh: "筆記" },
  "trade.source": { en: "Source", zh: "來源" },
  "trade.sourceManual": { en: "Manual", zh: "手動" },
  "trade.sourceIb": { en: "IBKR", zh: "IBKR" },
  "trade.assetClass": { en: "Asset class", zh: "類別" },
  "trade.multiplier": { en: "Contract multiplier", zh: "合約乘數" },
  "assetClass.stock": { en: "Stock", zh: "股票" },
  "assetClass.etf": { en: "ETF", zh: "ETF" },
  "assetClass.option": { en: "Option", zh: "期權" },
  "assetClass.futures": { en: "Futures", zh: "期貨" },
  "assetClass.forex": { en: "Forex", zh: "外匯" },
  "assetClass.crypto": { en: "Crypto", zh: "加密貨幣" },
  "trade.strategyNew": { en: "＋ New strategy…", zh: "＋ 新增策略…" },
  "trade.strategyNewPlaceholder": { en: "Name the new strategy", zh: "輸入新策略名稱" },

  // Form validation / hints
  "form.required": { en: "Required", zh: "必填" },
  "form.invalidNumber": { en: "Enter a valid number", zh: "請輸入有效數字" },
  "form.exitPairHint": { en: "Fill both exit date and exit price to close the trade", zh: "同時填寫離場日期與離場價即可平倉" },
  "form.exitAfterEntry": { en: "Exit date cannot be before entry date", zh: "離場日期不可早於入場日期" },
  "form.riskPreview": { en: "Risk", zh: "風險" },
  "form.pnlPreview": { en: "P/L", zh: "損益" },

  // Settings
  "settings.title": { en: "Settings", zh: "設定" },
  "settings.profile": { en: "Profile", zh: "個人資料" },
  "settings.language": { en: "Language", zh: "語言" },
  "settings.theme": { en: "Theme", zh: "外觀" },
  "settings.themeLight": { en: "Light", zh: "淺色" },
  "settings.themeDark": { en: "Dark", zh: "深色" },
  "settings.themeSystem": { en: "System", zh: "跟隨系統" },
  "settings.capital": { en: "Capital (USD)", zh: "本金（USD）" },
  "settings.riskPct": { en: "Risk per trade % (1R)", zh: "每筆風險 %（1R）" },
  "settings.saved": { en: "Settings saved", zh: "設定已儲存" },
  "settings.accounts": { en: "Trading accounts", zh: "交易帳戶" },
  "settings.accountName": { en: "Account name", zh: "帳戶名稱" },
  "settings.broker": { en: "Broker", zh: "券商" },
  "settings.brokerManual": { en: "Manual", zh: "手動記錄" },
  "settings.brokerIbkr": { en: "Interactive Brokers", zh: "Interactive Brokers" },
  "settings.addAccount": { en: "Add account", zh: "新增帳戶" },
  "settings.accountAdded": { en: "Account added", zh: "帳戶已新增" },
  "settings.noAccounts": { en: "No accounts yet", zh: "尚未新增帳戶" },

  // IB connection
  "ib.title": { en: "IBKR auto-sync", zh: "IBKR 自動同步" },
  "ib.description": {
    en: "Connect via IBKR Flex Web Service: create an Activity Flex Query and a Flex Token in Client Portal, then paste them below.",
    zh: "透過 IBKR Flex Web Service 連接：先在 Client Portal 建立 Activity Flex Query 與 Flex Token，然後在下方貼上。",
  },
  "ib.token": { en: "Flex token", zh: "Flex Token" },
  "ib.queryId": { en: "Flex query ID", zh: "Flex Query ID" },
  "ib.connect": { en: "Connect", zh: "連接" },
  "ib.connected": { en: "Connected", zh: "已連接" },
  "ib.syncNow": { en: "Sync now", zh: "立即同步" },
  "ib.syncing": { en: "Syncing…", zh: "同步中…" },
  "ib.disconnect": { en: "Disconnect", zh: "中斷連接" },
  "ib.disconnectConfirm": { en: "Disconnect this account? Synced trades stay.", zh: "確定中斷此帳戶的連接？已同步的交易會保留。" },
  "ib.lastSynced": { en: "Last synced", zh: "上次同步" },
  "ib.never": { en: "Never", zh: "從未同步" },
  "ib.syncDone": { en: "Sync complete", zh: "同步完成" },
  "ib.syncError": { en: "Sync failed", zh: "同步失敗" },
  "ib.statusError": { en: "Connection error — check token validity", zh: "連接錯誤——請檢查 Token 是否有效" },
  "ib.errNotReady": { en: "IB statement not ready yet — try again in a minute", zh: "IB 報表尚未準備好，請一分鐘後再試" },
  "ib.errSyncInProgress": { en: "A sync is already in progress — please wait", zh: "同步正在進行中，請稍候" },
  "ib.errRejected": { en: "IBKR rejected the request — check the token and query ID", zh: "IBKR 拒絕了請求——請檢查 Token 與 Query ID" },
  "ib.errUnreachable": { en: "Could not reach IBKR — try again later", zh: "無法連接 IBKR，請稍後再試" },
  "ib.disconnected": { en: "Disconnected", zh: "已中斷連接" },

  // Common
  "common.save": { en: "Save", zh: "儲存" },
  "common.cancel": { en: "Cancel", zh: "取消" },
  "common.delete": { en: "Delete", zh: "刪除" },
  "common.edit": { en: "Edit", zh: "編輯" },
  "common.add": { en: "Add", zh: "新增" },
  "common.close": { en: "Close", zh: "關閉" },
  "common.confirm": { en: "Confirm", zh: "確認" },
  "common.toggleTheme": { en: "Toggle theme", zh: "切換外觀" },
  "common.syncedReadOnly": {
    en: "Synced from IBKR — prices and quantities are managed by sync",
    zh: "由 IBKR 同步——價格與股數由同步管理",
  },
  "common.loading": { en: "Loading…", zh: "載入中…" },
  "common.error": { en: "Something went wrong", zh: "發生錯誤" },
  "common.notFoundTitle": { en: "Page not found", zh: "找不到頁面" },
  "common.backHome": { en: "Back to dashboard", zh: "返回總覽" },
} as const satisfies Record<string, TranslationEntry>;

export type TranslationKey = keyof typeof translations;
