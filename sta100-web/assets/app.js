const state = {
  page: 'model',
  branding: { profile: 'anfu', logoAsset: 'assets/anfu-icon.png', supportEmail: 'support@avwainfo.com', supportWebsite: 'https://www.avwainfo.com' },
  lang: localStorage.getItem('a100-lang') || 'en',
  theme: localStorage.getItem('a100-theme') || 'light',
  subscription: true,
  recExpanded: false,
  agentCategory: 'all',
  customerSearch: '',
  customerType: 'all',
  customerCountry: 'all',
  customerSort: { field: 'updated', direction: 'desc' },
  leadSearch: '',
  leadType: 'all',
  leadCountry: 'all',
  leadStatus: 'all',
  leadSort: { field: 'updated', direction: 'desc' },
  quoteSearch: '',
  quoteStatus: 'all',
  quoteView: 'table',
  quoteSort: { field: 'value', direction: 'desc' },
  quoteDateFrom: '',
  quoteDateTo: '',
  orderSearch: '',
  orderStatus: 'all',
  orderSort: { field: 'value', direction: 'desc' },
  orderDateFrom: '',
  orderDateTo: '',
  documentSearch: '',
  documentType: 'all',
  documentStatus: 'all',
  productView: 'grid',
  productSearch: '',
  productCategory: 'all',
  productSort: 'updated',
  supplierSearch: '',
  supplierSort: 'updated',
  fileSearch: '',
  newsExpanded: false,
  newsCategory: '全部',
  newsRefreshLoading: false,
  recommendRefreshLoading: false,
  refreshActions: new Set(),
  businessDataError: '',
  tokenUsageError: '',
  templatesError: '',
  newsRefreshError: '',
  recommendRefreshError: '',
  telegramPairingRefreshError: '',
  channelQRRefreshError: '',
  recommendationShowLimit: 5,
  newsFetchLimit: 5,
  newsShowLimit: 20,
  newsFrequency: '1小时',
  newsCountries: '德国、法国、波兰、瑞典',
  newsTopics: 'E-bike、智能骑行、经销商、欧盟法规',
  newsSources: 'EUR-Lex\nBike Europe\nCycling Industry News\nEurobike',
  newsMediaCatalog: [],
  newsMediaCategories: [],
  newsMediaIDs: [],
  newsCustomSources: '',
  newsMediaFilterCategories: [],
  settingsTab: 'model',
  modelConfigured: false,
  oemCategories: [],
  oemCategory: '全部骑行类目',
  oemQuery: 'E-bike 电池 OEM 100 组',
  customerSearchMode: 'local',
  customerSearchQuery: '德国 E-bike 经销商',
  customerSearchInternet: false,
  customerHasContact: true,
  discoveryCountry: '德国',
  discoveryCities: ['柏林'],
  discoveryTypes: ['Distributor'],
  discoveryShowLimit: 10,
  openClawStatus: null,
  memoryPluginStatus: null,
  memoryPluginLoading: false,
  openClawStatusLoading: false,
  openClawRestart: { phase: 'idle', message: '' },
  openClawRestoreLoading: false,
	openClawOperationState: null,
	openClawOperationStateLoading: false,
	openClawOperationMonitor: null,
  openClawGatePromptState: '',
  openClawModels: null,
  openClawModelsLoading: false,
  openClawModelsPromise: null,
  openClawProviders: null,
  openClawProvidersLoading: false,
  openClawProvidersPromise: null,
  openClawProvidersError: '',
  openClawChannels: null,
  openClawChannelsLoading: false,
  openClawChannelsError: '',
  openClawJobs: null,
  openClawJobsLoading: false,
  openClawJobsError: '',
  openClawCronStatus: null,
  overviewAutomation: null,
  channelActionLoading: {},
  scheduleActionLoading: {},
  channelQR: null,
  channelQRPollTimer: null,
  channelQRStartedAt: 0,
  weixinQRCancelPromise: null,
  weixinQRStartPromise: null,
  whatsappQRCancelPromise: null,
  whatsappQRStartPromise: null,
  telegramPairingPollTimer: null,
  telegramPairingPollDeadline: 0,
  telegramPairingPollAccount: '',
  telegramPairingPollInFlight: false,
  telegramPairingPollGeneration: 0,
  modalContext: null,
  modalDismissOnBackdrop: true,
  modelProviderSelection: '',
  modelSearch: '',
  modelDraftMode: 'create',
  modelDraftFamilyKey: '',
  modelDraftKey: '',
  modelDraftOriginalKey: '',
  modelDraftAPIKey: '',
  modelDraftAPIKeyProvider: '',
  channelSearch: '',
  channelSkillRoutes: [],
  channelSkillDefinitions: [],
  channelSkillSessions: [],
  channelSkillLoading: false,
  channelSkillError: '',
  openClawSkills: null,
  openClawSkillsLoading: false,
  openClawSkillsError: '',
  openClawMemory: null,
  openClawMemoryLoading: false,
  openClawMemoryError: '',
  emailSettings: null,
  emailSettingsLoading: false,
  emailSettingsError: '',
  emailDiagnostics: null,
  emailDiagnosticsLoading: false,
  mailboxDeepLinkHandled: false,
  mailApp: null,
  mailAppLoading: false,
  mailAppError: '',
  mailAccounts: [],
  mailProviders: [],
  mailAccountsLoading: false,
  applicationDetail: '',
  modelTestResult: null,
  modelSyncMonitorToken: 0,
  modelTestLoading: false,
  modelModalOperation: '',
  modelModalOperationToken: 0,
  testingModelKey: '',
  openClawAgents: null,
  openClawAgentsLoading: false,
  agentChats: {},
  agentChatHistoryLoading: {},
  agentChatHistoryLoaded: {},
  agentChatAtBottom: {},
  agentInternetAllowlists: {},
  agentModelSelections: {},
  agentSourceSelections: {},
  agentChatProgress: {},
  agentChatPending: {},
  agentChatControllers: {},
  activeAgentChatID: '',
  chatAttachmentsByAgent: {},
  chatAttachments: [],
  mailAccountDraft: null,
  mailCredentialDraft: {password: '', authorizationCode: ''},
  mailAccountActionPending: false,
  mailAccountTestingID: '',
  mailAgentSetupDraft: null,
  mailAgentChatDraft: '',
  tasksLoading: false,
  tasksLoaded: false,
  showApiKey: false,
  formContext: null,
  selectedRows: {
    customers: new Set(),
    quotes: new Set(),
    orders: new Set(),
  },
  customerVisibleColumns: new Set(['customer','type','country','city','contact','orders','total','rating','updated']),
  customerCommunications: {},
  leadCommunications: {},
  supplierCommunications: {},
  quoteDraftLines: [],
  orderDraftLines: [],
  templateUploads: [],
  templates: [],
  templatesLoading: false,
  templateKind: 'document',
  templateSort: { field: 'updated', direction: 'desc' },
  templatePage: 1,
  templatePageSize: 10,
  selectedUploadFile: null,
  selectedUpgradeFile: null,
  pendingUpgrade: null,
  upgradeImportPending: false,
  upgradeStatusUpdatedAt: '',
  upgradeStatusObservedAt: 0,
  upgradeStatusStaleNotified: false,
  upgradeInstallPending: false,
  upgradeStatusPollToken: 0,
  upgradeResumeChecked: false,
  systemHealth: null,
  systemHealthLoading: false,
  lastAgentBackup: null,
  overviewDataStatus: '',
  lastWeeklyReport: null,
  assistantResults: {},
  overviewPending: {},
  tokenUsage: null,
  commandSearchSeq: 0,
  businessDataLoaded: false,
};

const authState = {
  username: 'admin',
  mode: 'login',
  message: '',
  authenticated: false,
  masterPassword: '',
};

const chatProgressSteps = [
  ['agent-knowledge-context','Agent 知识库'],
  ['attachments','附件处理'],
  ['target-agent','当前智能体'],
];
const chatProgressTimers = {};

const pageMeta = {
  overview: { zh: '概览', en: 'Overview', eyebrow: { zh: 'AI Assistant / 工作台', en: 'AI Assistant / Workspace' }, emoji: '📊' },
  agents: { zh: '智能体', en: 'Agents', eyebrow: { zh: 'AI Assistant / 智能协作', en: 'AI Assistant / Collaboration' }, emoji: '🤖' },
  customers: { zh: '客户', en: 'Customers', eyebrow: { zh: 'AI Assistant / 业务管理', en: 'AI Assistant / Business' }, emoji: '👥' },
  leads: { zh: '线索', en: 'Leads', eyebrow: { zh: 'AI Assistant / 业务管理', en: 'AI Assistant / Business' }, emoji: '🎯' },
  quotes: { zh: '报价单', en: 'Quotes', eyebrow: { zh: 'AI Assistant / 业务管理', en: 'AI Assistant / Business' }, emoji: '📄' },
  orders: { zh: '订单', en: 'Orders', eyebrow: { zh: 'AI Assistant / 业务管理', en: 'AI Assistant / Business' }, emoji: '📦' },
  documents: { zh: '单据', en: 'Documents', eyebrow: { zh: 'AI Assistant / 外贸单据', en: 'AI Assistant / Trade Docs' }, emoji: '🧾' },
  products: { zh: '产品库', en: 'Products', eyebrow: { zh: 'AI Assistant / 业务管理', en: 'AI Assistant / Business' }, emoji: '🚲' },
  suppliers: { zh: '供应商', en: 'Suppliers', eyebrow: { zh: 'AI Assistant / 业务管理', en: 'AI Assistant / Business' }, emoji: '🏭' },
  database: { zh: '数据库', en: 'Database', eyebrow: { zh: 'AI Assistant / 私有知识', en: 'AI Assistant / Private Knowledge' }, emoji: '📚' },
  news: { zh: '新闻设置', en: 'News', eyebrow: { zh: 'AI Assistant / 行业情报', en: 'AI Assistant / Industry Intel' }, emoji: '📰' },
  settings: { zh: '设置', en: 'Settings', eyebrow: { zh: 'AI Assistant / 系统管理', en: 'AI Assistant / System' }, emoji: '⚙️' },
  model: { zh: '模型', en: 'LLM', eyebrow: { zh: 'AI Assistant / 系统管理', en: 'AI Assistant / System' }, emoji: '🧠' },
  channels: { zh: '通道', en: 'Channel', eyebrow: { zh: 'AI Assistant / 系统管理', en: 'AI Assistant / System' }, emoji: '💬' },
  apps: { zh: '应用', en: 'Application', eyebrow: { zh: 'AI Assistant / 应用', en: 'AI Assistant / Apps' }, emoji: '🧩' },
  email: { zh: '邮箱配置', en: 'Email Setup', eyebrow: { zh: 'AI Assistant / 系统管理', en: 'AI Assistant / System' }, emoji: '✉️' },
  backup: { zh: '智能体备份', en: 'Agent Backup', eyebrow: { zh: 'AI Assistant / 系统管理', en: 'AI Assistant / System' }, emoji: '🗄️' },
  system: { zh: '系统', en: 'System', eyebrow: { zh: 'AI Assistant / 系统管理', en: 'AI Assistant / System' }, emoji: '🖥️' },
  upgrade: { zh: '升级', en: 'Upgrade', eyebrow: { zh: 'AI Assistant / 系统管理', en: 'AI Assistant / System' }, emoji: '⬆️' },
  skills: { zh: 'Skill 技能', en: 'Skill', eyebrow: { zh: 'AI Assistant / OpenClaw', en: 'AI Assistant / OpenClaw' }, emoji: '✨' },
  memory: { zh: '记忆管理', en: 'Memory', eyebrow: { zh: 'AI Assistant / OpenClaw', en: 'AI Assistant / OpenClaw' }, emoji: '🗃️' },
};

const translations = {
  zh: {
    productSubtitle: 'AI Assistant', navOverview: '概览', navAgents: '智能体', navCustomers: '客户', navLeads: '线索',
    navQuotes: '报价单', navOrders: '订单', navDocuments: '单据', navProducts: '产品库', navSuppliers: '供应商', navDatabase: '数据库',
    navNews: '行业新闻', navSettings: '设置', serverOnline: '服务在线', serverRegion: '欧洲节点', localAccount: '本机账户',
  },
  en: {
    productSubtitle: 'AI Assistant', navOverview: 'Overview', navAgents: 'Agents', navCustomers: 'Customers', navLeads: 'Leads',
    navQuotes: 'Quotes', navOrders: 'Orders', navDocuments: 'Documents', navProducts: 'Products', navSuppliers: 'Suppliers', navDatabase: 'Database',
    navNews: 'Industry News', navSettings: 'Settings', serverOnline: 'Service online', serverRegion: 'Europe node', localAccount: 'Local account',
  },
};

const metrics = [
  { key: 'tasks', label: '今日待办', value: 0, icon: 'list-checks', detail: '等待业务数据接入' },
  { key: 'meetings', label: '今日会议', value: 0, icon: 'calendar-clock', detail: '等待日程数据接入' },
  { key: 'documents', label: '今日处理文档', value: 0, icon: 'file-check-2', detail: '等待文档数据接入' },
  { key: 'orders', label: '进行中订单', value: 0, icon: 'package-open', detail: '订单模块实时聚合' },
  { key: 'chats', label: '今日对话', value: 0, icon: 'messages-square', detail: '等待智能体会话数据' },
  { key: 'news', label: '行业资讯', value: 0, icon: 'radio-tower', detail: '等待行业新闻数据' },
];

const recommendations = [];
const tasks = [];

const agents = [
  ['出口业务助手', 'ExportAgent', 'trade', 'briefcase-business', '报价、贸易条款、出口流程与风险检查', ['生成欧洲报价', '检查贸易条款', '准备出口清单']],
  ['支付条款助手', 'PaymentAdvisor', 'trade', 'landmark', '分析 T/T、L/C、O/A 等收款条件', ['比较付款方式', '评估账期风险', '生成付款建议']],
  ['物流路线助手', 'ShippingETA', 'trade', 'ship', '估算航线、时效、节点和异常风险', ['查询欧洲航线', '估算到港时间', '检查物流风险']],
  ['外贸单据助手', 'InvoiceAgent', 'trade', 'file-spreadsheet', '基于订单生成 PI、CI、PL 和报关单', ['生成 PI', '核对 CI', '生成全套单据']],
  ['中信保助手', 'SinosureAdvisor', 'trade', 'shield-check', '客户信用、额度与保险建议', ['评估客户信用', '核对信用额度', '准备投保资料']],
  ['合规计算助手', 'CBAMCalculator', 'trade', 'scale', '欧盟法规、关税和合规检查', ['查询欧盟法规', '检查 HS CODE', '生成合规摘要']],
  ['商务邮件助手', 'EmailGenerator', 'trade', 'mail-plus', '生成多语言客户开发与跟进邮件', ['写首次开发信', '跟进未回复客户', '翻译商务邮件']],
  ['价格监测助手', 'PriceTracker', 'trade', 'chart-no-axes-combined', '跟踪产品、原料和市场价格变化', ['比较价格变化', '查看价格预警', '生成调价建议']],
  ['库存管理助手', 'InventoryAgent', 'retail', 'warehouse', '库存盘点、补货与积压预警', ['查看缺货风险', '生成补货建议', '分析库存周转']],
  ['库存出清助手', 'InventoryClearanceAgent', 'retail', 'package-x', '为滞销库存匹配处置渠道和节奏', ['制定 30 天计划', '匹配清仓渠道', '估算回款']],
  ['B2B 平台助手', 'B2BMarketplaceAgent', 'retail', 'store', '产品上架、平台订单和渠道建议', ['准备平台上架', '比较销售渠道', '检查产品资料']],
  ['二手交易助手', 'UsedBikeTradingAgent', 'retail', 'refresh-cw', '二手车辆估值、检测和交易流程', ['评估二手车', '生成检测清单', '准备交易说明']],
  ['维修诊断助手', 'RepairQA', 'retail', 'wrench', '基于手册和案例进行故障诊断', ['诊断变速异响', '查询维修手册', '生成维修步骤']],
  ['产品兼容助手', 'CompatibilityAgent', 'retail', 'combine', '整车、组件与智能骑行设备兼容匹配', ['检查 Di2 兼容', '匹配功率计', '推荐码表组合']],
  ['市场分析助手', 'MarketAnalyzer', 'market', 'chart-spline', '国家、品类、价格段和增长因素分析', ['分析德国市场', '比较欧洲国家', '生成市场报告']],
  ['国家进入助手', 'CountryAdvisor', 'market', 'map', '国家政策、渠道、客户与进入节奏建议', ['选择目标国家', '制定进入计划', '查看法规风险']],
  ['展会助手', 'ExhibitionAdvisor', 'market', 'calendar-search', '展会筛选、准备、联系人和跟进', ['查询欧洲展会', '准备参展清单', '生成跟进计划']],
  ['赛事营销助手', 'TeamRaceAdvisor', 'market', 'trophy', '赛事、车队、赞助与品牌曝光分析', ['筛选合作赛事', '评估赞助价值', '生成合作方案']],
  ['供应商聚合助手', 'SupplierAggregator', 'support', 'factory', '供应商发现、对比和风险核查', ['寻找配件供应商', '比较供应能力', '检查供应商风险']],
  ['品牌情报助手', 'BrandValueCrawler', 'support', 'badge-check', '品牌动态、产品线和渠道价值分析', ['分析竞品品牌', '跟踪新品', '生成品牌对比']],
  ['客户洞察助手', 'CustomerMeasurementAgent', 'support', 'scan-search', '客户公开信息、需求和匹配度分析', ['分析目标客户', '补充公开信息', '生成跟进重点']],
  ['知识检索助手', 'RAGAgent', 'support', 'book-open-check', '融合通用知识库和客户私有数据检索', ['搜索本地资料', '对比本地与互联网', '列出引用来源']],
  ['产品设计助手', 'DesignAdvisor', 'support', 'pen-tool', '产品配色、几何、人体工学和规格建议', ['生成配色建议', '检查几何参数', '整理产品规格']],
  ['骑行路线助手', 'RouteFetcher', 'support', 'route', '路线、天气、补给点和骑行计划', ['规划骑行路线', '检查天气风险', '生成补给计划']],
  ['邮箱智能体', 'mail_reader', 'support', 'mail', '通过受控邮箱能力查看、搜索、总结和发送邮件', ['查看未读邮件', '搜索并总结邮件', '写邮件并发送']],
];

const agentEmojis = ['🛒','💱','🚢','🧾','🛡️','🌱','✉️','💰','📦','💸','🤝','🔄','🔧','⚙️','📈','🌍','🎪','🏆','🏭','💎','📏','🛍️','🎨','🛤️','✉️'];
const agentIDs = ['export-agent','payment-advisor','shipping-eta','invoice-agent','sinosure-advisor','cbam-calculator','email-generator','price-tracker','inventory-agent','inventory-clearance-agent','b2b-marketplace-agent','used-bike-trading-agent','repair-qa','compatibility-agent','market-analyzer','country-advisor','exhibition-advisor','team-race-advisor','supplier-aggregator','brand-value-crawler','customer-measurement-agent','rag-agent','design-advisor','route-fetcher','mail_reader'];
const agentFallbackIcons = ['briefcase-business','landmark','ship','file-spreadsheet','shield-check','scale','mail-plus','chart-no-axes-combined','warehouse','package-x','store','refresh-cw','wrench','combine','chart-spline','map','calendar-search','trophy','factory','badge-check','scan-search','book-open-check','pen-tool','route','mail'];
const defaultInternetAllowlist = ['eur-lex.europa.eu','bike-eu.com','cyclingindustry.news','eurobike.com'];

const customers = [];

const leads = [];

const quotes = [];

const orders = [];

const documents = [];

const products = [];

const suppliers = [];

const files = [];

const scheduledJobs = [];

const news = [];

// 业务内容只以登录后 bootstrap 返回的数据为准，接口失败时保持空状态。
[recommendations, customers, quotes, orders, documents, products, suppliers, files, news].forEach(records => records.splice(0));
metrics.forEach(metric => { metric.value = 0; });

const unifiedSearchCustomers = [];
const localDiscoveryLeads = [];

function stableKeyPart(value) {
  const text = String(value || '').trim().toLowerCase();
  if (!text) return 'all';
  let hash = 2166136261;
  for (let i = 0; i < text.length; i++) {
    hash ^= text.charCodeAt(i);
    hash = Math.imul(hash, 16777619);
  }
  return `k${(hash >>> 0).toString(16)}`;
}

const discoveryCities = {
  中国: ['北京','上海','广州','深圳','杭州','成都','重庆','苏州','宁波','厦门','东莞','天津','青岛','武汉','西安'],
  阿尔巴尼亚: ['地拉那','都拉斯','发罗拉'], 安道尔: ['安道尔城','莱塞斯卡尔德'], 亚美尼亚: ['埃里温','久姆里'],
  奥地利: ['维也纳','格拉茨','林茨','萨尔茨堡','因斯布鲁克'], 阿塞拜疆: ['巴库','占贾'], 白俄罗斯: ['明斯克','戈梅利','布列斯特'],
  比利时: ['布鲁塞尔','安特卫普','根特','列日','布鲁日'], 波黑: ['萨拉热窝','巴尼亚卢卡','莫斯塔尔'], 保加利亚: ['索非亚','普罗夫迪夫','瓦尔纳','布尔加斯'],
  克罗地亚: ['萨格勒布','斯普利特','里耶卡','奥西耶克'], 塞浦路斯: ['尼科西亚','利马索尔','拉纳卡'], 捷克: ['布拉格','布尔诺','俄斯特拉发','比尔森'],
  丹麦: ['哥本哈根','奥胡斯','欧登塞','奥尔堡'], 爱沙尼亚: ['塔林','塔尔图','纳尔瓦'], 芬兰: ['赫尔辛基','埃斯波','坦佩雷','图尔库','奥卢'],
  法国: ['巴黎','里昂','马赛','图卢兹','波尔多','里尔','南特','斯特拉斯堡'], 格鲁吉亚: ['第比利斯','巴统','库塔伊西'],
  德国: ['柏林','汉堡','慕尼黑','科隆','法兰克福','斯图加特','杜塞尔多夫','莱比锡','纽伦堡'],
  希腊: ['雅典','塞萨洛尼基','帕特雷','伊拉克利翁'], 匈牙利: ['布达佩斯','德布勒森','塞格德','米什科尔茨'], 冰岛: ['雷克雅未克','科帕沃于尔','阿克雷里'],
  爱尔兰: ['都柏林','科克','利默里克','戈尔韦'], 意大利: ['罗马','米兰','都灵','佛罗伦萨','博洛尼亚','那不勒斯','威尼斯'], 科索沃: ['普里什蒂纳','普里兹伦'],
  哈萨克斯坦: ['阿斯塔纳','阿拉木图','阿克套'], 拉脱维亚: ['里加','陶格夫匹尔斯','利耶帕亚'], 列支敦士登: ['瓦杜兹','沙恩'], 立陶宛: ['维尔纽斯','考纳斯','克莱佩达'], 卢森堡: ['卢森堡市','埃施'],
  马耳他: ['瓦莱塔','斯利马','比尔基卡拉'], 摩尔多瓦: ['基希讷乌','伯尔兹'], 摩纳哥: ['摩纳哥城','蒙特卡洛'], 黑山: ['波德戈里察','布德瓦','科托尔'],
  荷兰: ['阿姆斯特丹','鹿特丹','乌得勒支','海牙','埃因霍温'], 北马其顿: ['斯科普里','比托拉','奥赫里德'], 挪威: ['奥斯陆','卑尔根','特隆赫姆','斯塔万格'],
  波兰: ['华沙','克拉科夫','弗罗茨瓦夫','波兹南','格但斯克','罗兹'], 葡萄牙: ['里斯本','波尔图','布拉加','科英布拉'],
  罗马尼亚: ['布加勒斯特','克卢日-纳波卡','蒂米什瓦拉','雅西'], 俄罗斯: ['莫斯科','圣彼得堡','喀山','加里宁格勒'], 圣马力诺: ['圣马力诺市','塞拉瓦莱'],
  塞尔维亚: ['贝尔格莱德','诺维萨德','尼什'], 斯洛伐克: ['布拉迪斯拉发','科希策','日利纳'], 斯洛文尼亚: ['卢布尔雅那','马里博尔','科佩尔'],
  西班牙: ['马德里','巴塞罗那','瓦伦西亚','塞维利亚','马拉加','毕尔巴鄂'], 瑞典: ['斯德哥尔摩','哥德堡','马尔默','乌普萨拉'],
  瑞士: ['苏黎世','日内瓦','巴塞尔','伯尔尼','洛桑'], 土耳其: ['伊斯坦布尔','安卡拉','伊兹密尔','布尔萨'], 乌克兰: ['基辅','利沃夫','敖德萨','第聂伯罗'],
  英国: ['伦敦','曼彻斯特','伯明翰','爱丁堡','布里斯托尔','利兹'], 梵蒂冈: ['梵蒂冈城'],
};

// 客户发现使用静态地域目录，避免每次打开页面都依赖网络查询国家和城市。
Object.assign(discoveryCities, {
  全球: ['全球'],
  阿富汗: ['喀布尔','赫拉特','坎大哈'], 阿尔及利亚: ['阿尔及尔','奥兰','君士坦丁'],
  安哥拉: ['罗安达','本格拉','洛比托'], 安提瓜和巴布达: ['圣约翰'], 阿根廷: ['布宜诺斯艾利斯','科尔多瓦','罗萨里奥','门多萨'],
  澳大利亚: ['堪培拉','悉尼','墨尔本','布里斯班','珀斯','阿德莱德'], 巴哈马: ['拿骚','弗里波特'],
  巴林: ['麦纳麦','里法'], 孟加拉国: ['达卡','吉大港','库尔纳'], 巴巴多斯: ['布里奇敦'],
  伯利兹: ['贝尔莫潘','伯利兹城'], 贝宁: ['波多诺伏','科托努'], 不丹: ['廷布','帕罗'],
  玻利维亚: ['苏克雷','拉巴斯','圣克鲁斯'], 博茨瓦纳: ['哈博罗内','弗朗西斯敦'],
  巴西: ['巴西利亚','圣保罗','里约热内卢','贝洛奥里藏特','库里蒂巴','阿雷格里港'],
  文莱: ['斯里巴加湾市'], 布基纳法索: ['瓦加杜古','博博迪乌拉索'], 布隆迪: ['基特加','布琼布拉'],
  佛得角: ['普拉亚','明德卢'], 柬埔寨: ['金边','暹粒','西哈努克市'], 喀麦隆: ['雅温得','杜阿拉'],
  加拿大: ['渥太华','多伦多','蒙特利尔','温哥华','卡尔加里','埃德蒙顿'], 中非共和国: ['班吉'],
  乍得: ['恩贾梅纳','蒙杜'], 智利: ['圣地亚哥','瓦尔帕莱索','康塞普西翁'], 哥伦比亚: ['波哥大','麦德林','卡利','巴兰基亚'],
  科摩罗: ['莫罗尼'], 刚果共和国: ['布拉柴维尔','黑角'], 刚果民主共和国: ['金沙萨','卢本巴希','戈马'],
  哥斯达黎加: ['圣何塞','利蒙'], 科特迪瓦: ['亚穆苏克罗','阿比让'], 古巴: ['哈瓦那','圣地亚哥'],
  吉布提: ['吉布提市'], 多米尼克: ['罗索'], 多米尼加: ['圣多明各','圣地亚哥'],
  厄瓜多尔: ['基多','瓜亚基尔','昆卡'], 埃及: ['开罗','亚历山大','吉萨'], 萨尔瓦多: ['圣萨尔瓦多','圣安娜'],
  赤道几内亚: ['马拉博','巴塔'], 厄立特里亚: ['阿斯马拉','马萨瓦'], 埃斯瓦蒂尼: ['姆巴巴内','曼齐尼'],
  埃塞俄比亚: ['亚的斯亚贝巴','德雷达瓦'], 斐济: ['苏瓦','楠迪'], 加蓬: ['利伯维尔','让蒂尔港'],
  冈比亚: ['班珠尔','塞雷昆达'], 加纳: ['阿克拉','库马西','塔马利'], 格林纳达: ['圣乔治'],
  危地马拉: ['危地马拉城','克萨尔特南戈'], 几内亚: ['科纳克里','坎康'], 几内亚比绍: ['比绍'],
  圭亚那: ['乔治敦'], 海地: ['太子港','海地角'], 洪都拉斯: ['特古西加尔巴','圣佩德罗苏拉'],
  印度: ['新德里','孟买','班加罗尔','海得拉巴','金奈','加尔各答'], 印度尼西亚: ['雅加达','泗水','万隆','棉兰','巴厘巴板'],
  伊朗: ['德黑兰','马什哈德','伊斯法罕','设拉子'], 伊拉克: ['巴格达','巴士拉','摩苏尔'],
  以色列: ['耶路撒冷','特拉维夫','海法'], 牙买加: ['金斯敦','蒙特哥贝'], 日本: ['东京','大阪','名古屋','横滨','京都','福冈'],
  约旦: ['安曼','亚喀巴','伊尔比德'], 肯尼亚: ['内罗毕','蒙巴萨','基苏木'], 基里巴斯: ['南塔拉瓦'],
  朝鲜: ['平壤','清津'], 韩国: ['首尔','釜山','仁川','大邱','大田'], 科威特: ['科威特城','艾哈迈迪'],
  吉尔吉斯斯坦: ['比什凯克','奥什'], 老挝: ['万象','琅勃拉邦','巴色'], 黎巴嫩: ['贝鲁特','的黎波里'],
  莱索托: ['马塞卢','马费滕'], 利比里亚: ['蒙罗维亚','布坎南'], 利比亚: ['的黎波里','班加西'],
  马达加斯加: ['塔那那利佛','图阿马西纳'], 马拉维: ['利隆圭','布兰太尔'], 马来西亚: ['吉隆坡','乔治市','新山','怡保','马六甲'],
  马尔代夫: ['马累'], 马里: ['巴马科','廷巴克图'], 毛里塔尼亚: ['努瓦克肖特','努瓦迪布'],
  毛里求斯: ['路易港','居尔皮普'], 墨西哥: ['墨西哥城','瓜达拉哈拉','蒙特雷','普埃布拉','蒂华纳'],
  密克罗尼西亚: ['帕利基尔','科洛尼亚'], 蒙古: ['乌兰巴托','额尔登特'], 摩洛哥: ['拉巴特','卡萨布兰卡','马拉喀什','丹吉尔'],
  莫桑比克: ['马普托','贝拉','楠普拉'], 缅甸: ['内比都','仰光','曼德勒'], 纳米比亚: ['温得和克','鲸湾港'],
  瑙鲁: ['亚伦'], 尼泊尔: ['加德满都','博卡拉'], 新西兰: ['惠灵顿','奥克兰','基督城','汉密尔顿'],
  尼加拉瓜: ['马那瓜','莱昂'], 尼日尔: ['尼亚美','津德尔'], 尼日利亚: ['阿布贾','拉各斯','伊巴丹','卡诺','哈科特港'],
  阿曼: ['马斯喀特','塞拉莱'], 巴基斯坦: ['伊斯兰堡','卡拉奇','拉合尔','费萨拉巴德','白沙瓦'],
  帕劳: ['梅莱凯奥克','科罗尔'], 巴拿马: ['巴拿马城','科隆'], 巴布亚新几内亚: ['莫尔兹比港','莱城'],
  巴拉圭: ['亚松森','东方市'], 秘鲁: ['利马','阿雷基帕','库斯科'], 菲律宾: ['马尼拉','宿务','达沃','奎松市'],
  卡塔尔: ['多哈','赖扬'], 萨摩亚: ['阿皮亚'], 沙特阿拉伯: ['利雅得','吉达','麦加','达曼'],
  塞内加尔: ['达喀尔','图巴'], 塞舌尔: ['维多利亚'], 塞拉利昂: ['弗里敦','博城'],
  新加坡: ['新加坡'], 所罗门群岛: ['霍尼亚拉'], 索马里: ['摩加迪沙','哈尔格萨'],
  南非: ['比勒陀利亚','开普敦','约翰内斯堡','德班','伊丽莎白港'], 南苏丹: ['朱巴'],
  斯里兰卡: ['斯里贾亚瓦德纳普拉科特','科伦坡','康提'], 苏丹: ['喀土穆','恩图曼','苏丹港'],
  苏里南: ['帕拉马里博'], 叙利亚: ['大马士革','阿勒颇','霍姆斯'], 台湾: ['台北','高雄','台中','台南'],
  塔吉克斯坦: ['杜尚别','苦盏'], 坦桑尼亚: ['多多马','达累斯萨拉姆','阿鲁沙'], 泰国: ['曼谷','清迈','芭堤雅','普吉'],
  东帝汶: ['帝力'], 多哥: ['洛美','索科德'], 汤加: ['努库阿洛法'], 特立尼达和多巴哥: ['西班牙港','查瓜拉马斯'],
  突尼斯: ['突尼斯市','苏塞','斯法克斯'], 土库曼斯坦: ['阿什哈巴德','土库曼巴希'], 乌干达: ['坎帕拉','恩德培'],
  阿联酋: ['阿布扎比','迪拜','沙迦','阿治曼'], 美国: ['华盛顿','纽约','洛杉矶','旧金山','西雅图','芝加哥','波士顿','迈阿密'],
  乌拉圭: ['蒙得维的亚','萨尔托'], 乌兹别克斯坦: ['塔什干','撒马尔罕','布哈拉'], 瓦努阿图: ['维拉港','卢甘维尔'],
  委内瑞拉: ['加拉加斯','马拉开波','巴伦西亚'], 越南: ['河内','胡志明市','海防','岘港','芽庄'], 也门: ['萨那','亚丁'],
  赞比亚: ['卢萨卡','恩多拉','基特韦'], 津巴布韦: ['哈拉雷','布拉瓦约'],
  巴勒斯坦: ['拉姆安拉','加沙','伯利恒'], 马绍尔群岛: ['马朱罗','夸贾林'], 圣基茨和尼维斯: ['巴斯特尔'],
  圣卢西亚: ['卡斯特里'], 圣文森特和格林纳丁斯: ['金斯敦'], 圣多美和普林西比: ['圣多美'], 图瓦卢: ['富纳富提'],
});

const customerTypeLabels = {
  Distributor: ['经销商', 'Distributor'], Importer: ['进口商', 'Importer'], Customer: ['客户', 'Customer'],
  Reseller: ['转售商', 'Reseller'], Integrator: ['系统集成商', 'Integrator'], Supplier: ['供应商', 'Supplier'], Other: ['其它', 'Other'],
};
const customerRatingLabels = {
  Prospect: ['潜在客户', 'Prospect'], Active: ['活跃客户', 'Active'], Acquired: ['已成交', 'Acquired'], 'Market Failed': ['市场淘汰', 'Market Failed'],
};
const countryEnglishLabels = {
  中国: 'China', 德国: 'Germany', 法国: 'France', 意大利: 'Italy', 西班牙: 'Spain', 荷兰: 'Netherlands', 瑞典: 'Sweden',
  瑞士: 'Switzerland', 奥地利: 'Austria', 比利时: 'Belgium', 波兰: 'Poland', 丹麦: 'Denmark', 芬兰: 'Finland', 挪威: 'Norway',
  英国: 'United Kingdom', 爱尔兰: 'Ireland', 葡萄牙: 'Portugal', 希腊: 'Greece', 捷克: 'Czechia', 匈牙利: 'Hungary', 罗马尼亚: 'Romania',
  保加利亚: 'Bulgaria', 克罗地亚: 'Croatia', 斯洛伐克: 'Slovakia', 斯洛文尼亚: 'Slovenia', 爱沙尼亚: 'Estonia', 拉脱维亚: 'Latvia',
  立陶宛: 'Lithuania', 卢森堡: 'Luxembourg', 马耳他: 'Malta', 塞浦路斯: 'Cyprus', 冰岛: 'Iceland', 塞尔维亚: 'Serbia', 乌克兰: 'Ukraine',
};
Object.assign(countryEnglishLabels, {
  全球: 'Global', 阿富汗: 'Afghanistan', 阿尔及利亚: 'Algeria', 安哥拉: 'Angola', 安提瓜和巴布达: 'Antigua and Barbuda',
  阿根廷: 'Argentina', 澳大利亚: 'Australia', 巴哈马: 'Bahamas', 巴林: 'Bahrain', 孟加拉国: 'Bangladesh', 巴巴多斯: 'Barbados',
  伯利兹: 'Belize', 贝宁: 'Benin', 不丹: 'Bhutan', 玻利维亚: 'Bolivia', 博茨瓦纳: 'Botswana', 巴西: 'Brazil',
  文莱: 'Brunei', 布基纳法索: 'Burkina Faso', 布隆迪: 'Burundi', 佛得角: 'Cabo Verde', 柬埔寨: 'Cambodia', 喀麦隆: 'Cameroon',
  加拿大: 'Canada', 中非共和国: 'Central African Republic', 乍得: 'Chad', 智利: 'Chile', 哥伦比亚: 'Colombia', 科摩罗: 'Comoros',
  刚果共和国: 'Republic of the Congo', 刚果民主共和国: 'Democratic Republic of the Congo', 哥斯达黎加: 'Costa Rica', 科特迪瓦: 'Côte d’Ivoire',
  古巴: 'Cuba', 吉布提: 'Djibouti', 多米尼克: 'Dominica', 多米尼加: 'Dominican Republic', 厄瓜多尔: 'Ecuador', 埃及: 'Egypt',
  萨尔瓦多: 'El Salvador', 赤道几内亚: 'Equatorial Guinea', 厄立特里亚: 'Eritrea', 埃斯瓦蒂尼: 'Eswatini', 埃塞俄比亚: 'Ethiopia',
  斐济: 'Fiji', 加蓬: 'Gabon', 冈比亚: 'Gambia', 加纳: 'Ghana', 格林纳达: 'Grenada', 危地马拉: 'Guatemala',
  几内亚: 'Guinea', 几内亚比绍: 'Guinea-Bissau', 圭亚那: 'Guyana', 海地: 'Haiti', 洪都拉斯: 'Honduras', 印度: 'India',
  印度尼西亚: 'Indonesia', 伊朗: 'Iran', 伊拉克: 'Iraq', 以色列: 'Israel', 牙买加: 'Jamaica', 日本: 'Japan', 约旦: 'Jordan',
  肯尼亚: 'Kenya', 基里巴斯: 'Kiribati', 朝鲜: 'North Korea', 韩国: 'South Korea', 科威特: 'Kuwait', 吉尔吉斯斯坦: 'Kyrgyzstan',
  老挝: 'Laos', 黎巴嫩: 'Lebanon', 莱索托: 'Lesotho', 利比里亚: 'Liberia', 利比亚: 'Libya', 马达加斯加: 'Madagascar',
  马拉维: 'Malawi', 马来西亚: 'Malaysia', 马尔代夫: 'Maldives', 马里: 'Mali', 毛里塔尼亚: 'Mauritania', 毛里求斯: 'Mauritius',
  墨西哥: 'Mexico', 密克罗尼西亚: 'Micronesia', 蒙古: 'Mongolia', 摩洛哥: 'Morocco', 莫桑比克: 'Mozambique', 缅甸: 'Myanmar',
  纳米比亚: 'Namibia', 瑙鲁: 'Nauru', 尼泊尔: 'Nepal', 新西兰: 'New Zealand', 尼加拉瓜: 'Nicaragua', 尼日尔: 'Niger',
  尼日利亚: 'Nigeria', 阿曼: 'Oman', 巴基斯坦: 'Pakistan', 帕劳: 'Palau', 巴拿马: 'Panama', 巴布亚新几内亚: 'Papua New Guinea',
  巴拉圭: 'Paraguay', 秘鲁: 'Peru', 菲律宾: 'Philippines', 卡塔尔: 'Qatar', 萨摩亚: 'Samoa', 沙特阿拉伯: 'Saudi Arabia',
  塞内加尔: 'Senegal', 塞舌尔: 'Seychelles', 塞拉利昂: 'Sierra Leone', 新加坡: 'Singapore', 所罗门群岛: 'Solomon Islands',
  索马里: 'Somalia', 南非: 'South Africa', 南苏丹: 'South Sudan', 斯里兰卡: 'Sri Lanka', 苏丹: 'Sudan', 苏里南: 'Suriname',
  叙利亚: 'Syria', 台湾: 'Taiwan', 塔吉克斯坦: 'Tajikistan', 坦桑尼亚: 'Tanzania', 泰国: 'Thailand', 东帝汶: 'Timor-Leste',
  多哥: 'Togo', 汤加: 'Tonga', 特立尼达和多巴哥: 'Trinidad and Tobago', 突尼斯: 'Tunisia', 土库曼斯坦: 'Turkmenistan',
  乌干达: 'Uganda', 阿联酋: 'United Arab Emirates', 美国: 'United States', 乌拉圭: 'Uruguay', 乌兹别克斯坦: 'Uzbekistan',
  瓦努阿图: 'Vanuatu', 委内瑞拉: 'Venezuela', 越南: 'Vietnam', 也门: 'Yemen', 赞比亚: 'Zambia', 津巴布韦: 'Zimbabwe',
});

function bilingualLabel(pair) { return state.lang === 'en' ? `${pair[1]} / ${pair[0]}` : `${pair[0]} / ${pair[1]}`; }
function localizedCustomerType(value) { return customerTypeLabels[value] ? bilingualLabel(customerTypeLabels[value]) : value || '未设置'; }
function localizedCustomerRating(value) { return customerRatingLabels[value] ? bilingualLabel(customerRatingLabels[value]) : value || '未设置'; }
function localizedCountry(value) { return value ? `${state.lang === 'en' ? (countryEnglishLabels[value] || value) : value}${state.lang === 'en' && countryEnglishLabels[value] ? ` / ${value}` : state.lang === 'zh' && countryEnglishLabels[value] ? ` / ${countryEnglishLabels[value]}` : ''}` : '未设置'; }
function customerTypeOptions(selected='Customer') { return Object.keys(customerTypeLabels).map(value => ({ value, label: bilingualLabel(customerTypeLabels[value]) })); }
function customerRatingOptions() { return Object.keys(customerRatingLabels).map(value => ({ value, label: bilingualLabel(customerRatingLabels[value]) })); }
function countryOptions(selected='') { return Object.keys(discoveryCities).sort((a,b)=>a.localeCompare(b,'zh-CN')).map(value => ({ value, label: localizedCountry(value) })); }
function preferredAssistantCountries() {
  const out = [];
  if (state.discoveryCountry && typeof state.discoveryCountry === 'string') out.push(state.discoveryCountry);
  if (Array.isArray(state.discoveryCities)) out.push(...state.discoveryCities.filter(Boolean));
  if (Array.isArray(state.discoveryTypes) && state.discoveryTypes.length) out.push(state.discoveryTypes.join(' / '));
  return Array.from(new Set(out.map(v => String(v).trim()).filter(Boolean)));
}
function cityOptions(country, selected='') { return (discoveryCities[country] || []).map(value => ({ value, label: value })); }
function productStatusLabel(status) { return state.lang === 'en' ? ({ Active: 'Active', Review: 'Review', Inactive: 'Inactive' }[status] || status || 'Unset') : ({ Active: '已启用', Review: '待审核', Inactive: '已停用' }[status] || status || '未设置'); }
function refreshCustomerCityOptions(country, selected='') {
  const city = document.getElementById('customerCity');
  if (!city) return;
  const entries = cityOptions(country);
  const nextSelected = selected && entries.some(entry => entry.value === selected) ? selected : (entries[0]?.value || '');
  city.innerHTML = entries.map(entry => `<option value="${escapeAttr(entry.value)}" ${entry.value === nextSelected ? 'selected' : ''}>${escapeHTML(entry.label)}</option>`).join('');
}

function icon(name) { return `<i data-lucide="${name}"></i>`; }
function refreshButton(action, label, { busy = false, disabled = false, id = '' } = {}) {
  const accessibleLabel = escapeAttr(label);
  const pending = Boolean(busy || state.refreshActions.has(action));
  return `<button type="button" class="icon-button" data-action="${escapeAttr(action)}"${id ? ` id="${escapeAttr(id)}"` : ''} title="${accessibleLabel}" aria-label="${accessibleLabel}" aria-busy="${pending}"${disabled || pending ? ' disabled' : ''}>${icon(pending ? 'loader-circle' : 'refresh-cw')}</button>`;
}
function syncRefreshButtons(action, pending) {
  document.querySelectorAll(`[data-action="${CSS.escape(action)}"]`).forEach(button => {
    if (pending) {
      button.dataset.refreshWasDisabled = button.disabled ? 'true' : 'false';
      button.disabled = true;
      button.setAttribute('aria-busy', 'true');
      button.innerHTML = icon('loader-circle');
      return;
    }
    button.disabled = button.dataset.refreshWasDisabled === 'true';
    delete button.dataset.refreshWasDisabled;
    button.setAttribute('aria-busy', 'false');
    button.innerHTML = icon('refresh-cw');
  });
  applyIcons();
}
async function runRefreshAction(action, handler) {
  if (state.refreshActions.has(action)) return;
  state.refreshActions.add(action);
  syncRefreshButtons(action, true);
  try {
    await handler();
    const error = refreshActionError(action);
    if (error) {
      toast(text('刷新失败', 'Refresh failed'), localizeRefreshError(error), 'warning');
    } else {
      toast(text('刷新成功', 'Refresh successful'), text('最新信息已更新。', 'The latest information has been updated.'), 'success');
    }
  } catch (error) {
    toast(text('刷新失败', 'Refresh failed'), localizeRefreshError(error?.message || error), 'warning');
  } finally {
    state.refreshActions.delete(action);
    syncRefreshButtons(action, false);
  }
}
function refreshActionError(action) {
  const errors = {
    refresh: state.businessDataError || state.tokenUsageError,
    'refresh-token-usage': state.tokenUsageError,
    'refresh-recommendations': state.recommendRefreshError,
    'refresh-news': state.newsRefreshError,
    'refresh-openclaw-models': state.openClawModels?.error,
    'refresh-openclaw-channels': state.openClawChannelsError,
    'refresh-openclaw-skills': state.openClawSkillsError,
    'refresh-openclaw-jobs': state.openClawJobsError,
    'refresh-mail-app': state.mailAppError || state.emailDiagnostics?.warning,
    'refresh-mailboxes': state.emailDiagnostics?.warning,
    'refresh-email-settings': state.emailSettingsError,
    'refresh-templates': state.templatesError,
    'refresh-openclaw-system': state.systemHealth?.error || state.openClawStatus?.error,
    'refresh-telegram-pairing': state.telegramPairingRefreshError,
    'refresh-channel-qr': state.channelQRRefreshError,
  };
  return errors[action] || '';
}
function localizeRefreshError(error) {
  const message = String(error || '').trim();
  if (!message) return text('未能获取最新信息。', 'Could not retrieve the latest information.');
  return state.lang === 'en' ? localizeEnglishValue(message) : message;
}
function emojiIcon(emoji, fallbackIcon = 'circle') {
  return `<span class="emoji-stack" aria-hidden="true"><span class="emoji-char">${escapeHTML(emoji)}</span><i class="emoji-fallback-icon" data-lucide="${escapeAttr(fallbackIcon)}"></i></span>`;
}
function escapeAttr(value) { return String(value).replace(/&/g, '&amp;').replace(/"/g, '&quot;').replace(/</g, '&lt;').replace(/>/g, '&gt;'); }
function escapeHTML(value) { return String(value ?? '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;').replace(/'/g, '&#39;'); }
function safeExternalURL(value) { try { const url = new URL(String(value || '')); return ['http:','https:'].includes(url.protocol) ? url.href : ''; } catch { return ''; } }
function authMessage(message='') {
  authState.message = message;
  const node = document.getElementById('authMessage');
  if (node) node.textContent = message;
}
function clearToasts() {
  const region = document.getElementById('toastRegion');
  if (region) region.replaceChildren();
}
function renderAuthScreen() {
  const screen = document.getElementById('authScreen');
  if (!screen) return;
  const logoAsset = String(state.branding?.logoAsset || 'assets/anfu-icon.png');
  const loginView = authState.mode === 'login';
  const masterView = authState.mode === 'master';
  const resetView = authState.mode === 'reset';
  const body = loginView ? `<form class="auth-form" id="loginForm"><div class="form-field"><label for="loginUsername">登录用户名</label><input class="input" id="loginUsername" value="${escapeAttr(authState.username)}" readonly></div><div class="form-field"><label for="loginPassword">密码</label><input class="input" id="loginPassword" type="password" autocomplete="current-password" autofocus required></div><div id="authMessage" class="auth-message">${escapeHTML(authState.message)}</div><button class="button primary" type="submit">${icon('log-in')}登录</button><div class="auth-actions"><span class="secondary-text">本机账户</span><button class="auth-link" type="button" id="forgotPassword">忘记密码？</button></div></form>`
    : masterView ? `<form class="auth-form" id="masterForm"><div class="auth-back"><button class="auth-link" type="button" id="backToLogin">${icon('arrow-left')}返回登录</button></div><div class="form-field"><label for="masterPassword">万能密码</label><input class="input" id="masterPassword" type="password" autocomplete="off" autofocus required></div><div id="authMessage" class="auth-message">${escapeHTML(authState.message)}</div><button class="button primary" type="submit">${icon('shield-check')}验证并重置</button><p class="auth-note">仅用于设备维护。验证通过后可重新设置当前本机账户的用户名和密码。</p></form>`
    : `<form class="auth-form" id="resetForm"><div class="auth-back"><button class="auth-link" type="button" id="backToMaster">${icon('arrow-left')}返回上一步</button></div><div class="form-field"><label for="resetUsername">新用户名</label><input class="input" id="resetUsername" value="${escapeAttr(authState.username)}" autocomplete="username" required></div><div class="form-field"><label for="resetPassword">新密码</label><input class="input" id="resetPassword" type="password" autocomplete="new-password" minlength="4" required></div><div class="form-field"><label for="resetPasswordConfirm">确认新密码</label><input class="input" id="resetPasswordConfirm" type="password" autocomplete="new-password" minlength="4" required></div><div id="authMessage" class="auth-message">${escapeHTML(authState.message)}</div><button class="button primary" type="submit">${icon('key-round')}保存并进入工作台</button></form>`;
  screen.innerHTML = `<section class="auth-card"><header class="auth-head"><div class="auth-brand"><span class="auth-brand-icon"><img data-brand-logo src="${escapeAttr(logoAsset)}" alt="AI Assistant"></span><div><strong>AI Assistant</strong></div></div><h1 id="authTitle">${loginView ? '登录工作台' : resetView ? '重置本机账户' : '账户恢复'}</h1><p>${loginView ? `请输入 ${escapeHTML(authState.username)} 的密码继续使用。` : resetView ? '请设置新的用户名和登录密码。' : '请输入设备维护万能密码进入重置流程。'}</p></header><div class="auth-body">${body}</div></section>`;
  applyEnglishUI(screen);
  applyIcons();
  document.getElementById('loginForm')?.addEventListener('submit', event => { event.preventDefault(); void loginUser(); });
  document.getElementById('masterForm')?.addEventListener('submit', event => { event.preventDefault(); void verifyMasterPassword(); });
  document.getElementById('resetForm')?.addEventListener('submit', event => { event.preventDefault(); void resetCredentials(); });
  document.getElementById('forgotPassword')?.addEventListener('click', () => { authState.mode='master'; authState.masterPassword=''; authMessage(''); renderAuthScreen(); });
  document.getElementById('backToLogin')?.addEventListener('click', () => { authState.mode='login'; authState.masterPassword=''; authMessage(''); renderAuthScreen(); });
  document.getElementById('backToMaster')?.addEventListener('click', () => { authState.mode='master'; authState.masterPassword=''; authMessage(''); renderAuthScreen(); });
}
async function loadAuthCredentials() {
  try {
    const status = await apiFetch('/api/v1/auth/status');
    authState.username = status.username || 'admin';
    if (status.authenticated) await showAuthenticatedApp();
  } catch {
    authState.username = 'admin';
  }
  if (!authState.authenticated) renderAuthScreen();
}
function updateSidebarIdentity() {
  const username = authState.username || 'admin';
  const name = document.getElementById('sidebarUsername');
  const avatar = document.getElementById('sidebarAvatar');
  if (name) name.textContent = username;
  if (avatar) avatar.textContent = username.slice(0, 2).toUpperCase();
}
async function showAuthenticatedApp() {
  authState.authenticated = true;
  document.getElementById('authScreen').hidden = true;
  document.getElementById('appShell').hidden = false;
  updateSidebarIdentity();
  applyTranslations();
  setPage(state.page);
	// The global entry must become available even when the initial route is an
	// optional module instead of the model page.
	void loadOpenClawModels(true);
	void restoreOfflineUpgradeModal();
}
async function logoutUser() {
  try { await apiFetch('/api/v1/auth/logout', { method: 'POST', body: '{}' }); } catch { /* session may already be expired */ }
  closeModal(); closeDrawer(); closeCommand();
  authState.authenticated = false;
  authState.mode = 'login';
  authState.masterPassword = '';
  clearToasts();
  authMessage('');
  document.getElementById('appShell').hidden = true;
  document.getElementById('authScreen').hidden = false;
  renderAuthScreen();
}
async function loginUser() {
  const password = document.getElementById('loginPassword')?.value || '';
  try {
    const result = await apiFetch('/api/v1/auth/login', { method: 'POST', body: JSON.stringify({ username: authState.username, password }) });
    authState.username = result.username || authState.username;
    authMessage('');
    await showAuthenticatedApp();
  } catch (error) {
    authMessage(error.message || '用户名或密码不正确。');
    document.getElementById('loginPassword')?.focus();
  }
}
async function verifyMasterPassword() {
  const password = document.getElementById('masterPassword')?.value || '';
  try {
    await apiFetch('/api/v1/auth/verify-master', { method: 'POST', body: JSON.stringify({ masterPassword: password }) });
    authState.masterPassword = password;
    authState.mode = 'reset'; authMessage(''); renderAuthScreen();
  } catch (error) {
    authMessage(error.message || '万能密码不正确，无法进入重置流程。');
  }
}
async function resetCredentials() {
  const username = document.getElementById('resetUsername')?.value.trim() || '';
  const password = document.getElementById('resetPassword')?.value || '';
  const confirmation = document.getElementById('resetPasswordConfirm')?.value || '';
  if (!username) { authMessage('用户名不能为空。'); return; }
  if (password.length < 4) { authMessage('新密码至少需要 4 个字符。'); return; }
  if (password !== confirmation) { authMessage('两次输入的新密码不一致。'); return; }
  try {
    const result = await apiFetch('/api/v1/auth/reset', { method: 'POST', body: JSON.stringify({ masterPassword: authState.masterPassword, username, password }) });
    authState.username = result.username || username; authState.masterPassword = ''; authState.mode='login'; authMessage('');
    await showAuthenticatedApp();
    toast('账户已重置', `当前用户名已更新为 ${authState.username}。`, 'success');
  } catch (error) {
    authState.masterPassword = '';
    authState.mode = 'master';
    authMessage(error.message || '账户重置失败，请重新验证万能密码。');
    renderAuthScreen();
  }
}
function openAccountSettings() {
  openModal({ title: '账户与密码', eyebrow: '设置 / 本机账户', body: `<div class="form-grid"><div class="form-field full"><label>当前用户名</label><input class="input" value="${escapeAttr(authState.username)}" readonly></div>${inputField('当前密码','',true,false,'password','accountCurrentPassword')}${inputField('新用户名',authState.username,true,false,'text','accountNewUsername')}${inputField('新密码（留空则不修改）','',false,false,'password','accountNewPassword')}${inputField('确认新密码','',false,false,'password','accountNewPasswordConfirm')}<div class="auth-note form-field full"><span>${icon('shield-check')} 修改账户需要验证当前密码；忘记当前密码时请退出后使用登录页的万能密码重置流程。</span></div></div>`, footer: `${formFooter('保存账户','save-account-settings')}` });
}
async function saveAccountSettings() {
  const current = document.getElementById('accountCurrentPassword')?.value || '';
  const username = document.getElementById('accountNewUsername')?.value.trim() || '';
  const password = document.getElementById('accountNewPassword')?.value || '';
  const confirmation = document.getElementById('accountNewPasswordConfirm')?.value || '';
  if (!username) { toast('保存失败','用户名不能为空。','warning'); return; }
  if (password && password.length < 4) { toast('保存失败','新密码至少需要 4 个字符。','warning'); return; }
  if (password !== confirmation) { toast('保存失败','两次输入的新密码不一致。','warning'); return; }
  try {
    const result = await apiFetch('/api/v1/auth/account', { method: 'PATCH', body: JSON.stringify({ currentPassword: current, username, password: password || current }) });
    authState.username = result.username || username;
    updateSidebarIdentity(); closeModal(); renderPage(); toast('账户已更新', '下次登录将显示新的用户名。', 'success');
  } catch (error) {
    toast('保存失败', error.message || '账户保存失败。', 'warning');
  }
}
async function initAuth() {
  // A100-Private AI Assistant runs as a trusted local appliance; no login screen.
  authState.authenticated = true;
  authState.username = 'admin';
  await showAuthenticatedApp();
}
function badge(status) {
  const map = {
    Active: ['green', '活跃', 'Active'], Prospect: ['blue', '潜在', 'Prospect'], Customer: ['green', '客户', 'Customer'],
    Draft: ['neutral', '草稿', 'Draft'], Delivered: ['blue', '已发送', 'Delivered'], Accepted: ['green', '已接受', 'Accepted'],
    Rejected: ['red', '已拒绝', 'Rejected'], Confirmed: ['green', '已确认', 'Confirmed'], Production: ['amber', '生产中', 'Production'],
    Shipped: ['blue', '已发运', 'Shipped'], Completed: ['green', '已完成', 'Completed'], Review: ['amber', '待复核', 'Review'],
    Indexed: ['green', '已索引', 'Indexed'], '已启用': ['green', '已启用', 'Active'], '已停用': ['neutral', '已停用', 'Inactive'],
    '执行中': ['blue', '执行中', 'Running'], '执行成功': ['green', '执行成功', 'Succeeded'], '执行失败': ['red', '执行失败', 'Failed'],
    '等待首次运行': ['amber', '等待首次运行', 'Waiting'], '未同步': ['red', '未同步', 'Unsynced'],
  };
  const [cls, zh, en] = map[status] || ['neutral', status, status];
  const label = state.lang === 'en' ? en : zh;
  return `<span class="badge ${cls}">${label}</span>`;
}

function applyIcons() {
  if (window.lucide) window.lucide.createIcons({ attrs: { 'aria-hidden': 'true' } });
}

function detectEmojiRendering() {
  const canvas = document.createElement('canvas');
  canvas.width = 36;
  canvas.height = 36;
  const context = canvas.getContext('2d', { willReadFrequently: true });
  if (!context) return false;
  context.clearRect(0, 0, canvas.width, canvas.height);
  context.font = '28px "STA100 Emoji", "Noto Color Emoji", "Apple Color Emoji", "Segoe UI Emoji", sans-serif';
  context.textBaseline = 'top';
  context.fillText('📊', 2, 2);
  const data = context.getImageData(0, 0, canvas.width, canvas.height).data;
  let painted = 0;
  let colored = 0;
  for (let index = 0; index < data.length; index += 4) {
    const alpha = data[index + 3];
    if (alpha < 16) continue;
    painted++;
    const r = data[index];
    const g = data[index + 1];
    const b = data[index + 2];
    if (Math.max(r, g, b) - Math.min(r, g, b) > 20) colored++;
  }
  return painted > 20 && colored > 8;
}

function applyEmojiRenderingMode() {
  const supportsEmoji = detectEmojiRendering();
  document.body.classList.toggle('emoji-fallback', !supportsEmoji);
}

function applyTranslations() {
  document.documentElement.lang = state.lang === 'en' ? 'en' : 'zh-CN';
  document.querySelectorAll('[data-lang]').forEach(button => {
    button.classList.toggle('active', button.dataset.lang === state.lang);
  });
  const languageSelect = document.querySelector('[data-lang-select]');
  if (languageSelect) languageSelect.value = state.lang;
  document.querySelectorAll('[data-i18n]').forEach(el => {
    const value = translations[state.lang][el.dataset.i18n];
    if (value) el.textContent = value;
  });
  syncNavigationLabels();
  syncPageHeading();
  syncThemeToggle();
  const disclaimer = document.getElementById('appGlobalDisclaimer');
  if (disclaimer) {
    disclaimer.innerHTML = `${icon('triangle-alert')}<span>${text('当前应用内容由 AI 生成，请仔细甄别。', 'Some content in this application is AI-generated. Please review it carefully.')}</span>`;
    applyIcons();
  }
}

function applyTheme() {
  state.theme = 'light';
  localStorage.setItem('a100-theme', 'light');
  document.documentElement.setAttribute('data-theme', 'light');
  syncThemeToggle();
}

function syncThemeToggle() {
  const button = document.getElementById('themeToggle');
  if (!button) return;
  const label = document.getElementById('themeToggleLabel');
  const iconSlot = document.getElementById('themeToggleIcon');
  const isDark = state.theme === 'dark';
  if (label) label.textContent = isDark ? text('浅色模式', 'Light') : text('深色模式', 'Dark');
  if (iconSlot) iconSlot.innerHTML = isDark ? icon('sun') : icon('moon');
  button.setAttribute('title', isDark ? text('切换到浅色模式', 'Switch to light mode') : text('切换到深色模式', 'Switch to dark mode'));
  button.setAttribute('aria-label', isDark ? text('切换到浅色模式', 'Switch to light mode') : text('切换到深色模式', 'Switch to dark mode'));
}

function toggleTheme() {
  state.theme = state.theme === 'dark' ? 'light' : 'dark';
  localStorage.setItem('a100-theme', state.theme);
  applyTheme();
}

function text(zh, en) {
  const shortZh = { '模型设置': '模型', '通道绑定': '通道', '应用管理': '应用', '系统信息': '系统' };
  const shortEn = { 'LLM Settings': 'LLM', 'Channel Binding': 'Channel', 'Application Management': 'Application', 'System Info': 'System' };
  if (state.lang === 'en') return shortEn[en] || en || shortZh[zh] || zh;
  return shortZh[zh] || zh;
}

// A number of legacy views predate the text(zh, en) helper and still contain
// literal Chinese labels. Keep one small compatibility dictionary so those
// views do not leak Chinese when the operator switches to English. Dynamic
// business values are left intact; only known UI phrases are replaced.
const englishUITranslations = [
  ['模型设置', 'LLM'], ['通道绑定', 'Channel'], ['应用管理', 'Application'], ['系统信息', 'System'],
  ['登录用户名', 'Username'], ['密码', 'Password'], ['登录', 'Sign in'], ['本机账户', 'Local account'], ['忘记密码？', 'Forgot password?'],
  ['返回登录', 'Back to sign in'], ['万能密码', 'Master password'], ['验证并重置', 'Verify and reset'], ['新用户名', 'New username'], ['新密码', 'New password'],
  ['确认新密码', 'Confirm new password'], ['返回上一步', 'Back'], ['保存并进入工作台', 'Save and open workspace'], ['登录工作台', 'Workspace sign in'],
  ['重置本机账户', 'Reset local account'], ['账户恢复', 'Account recovery'], ['账户与密码', 'Account and password'], ['当前用户名', 'Current username'],
  ['当前密码', 'Current password'], ['新密码（留空则不修改）', 'New password (leave blank to keep)'], ['保存账户', 'Save account'], ['账户已重置', 'Account reset'],
  ['账户已更新', 'Account updated'], ['用户名不能为空。', 'Username is required.'], ['新密码至少需要 4 个字符。', 'The new password must be at least 4 characters.'],
  ['两次输入的新密码不一致。', 'The passwords do not match.'], ['用户名或密码不正确。', 'The username or password is incorrect.'],
  ['万能密码不正确，无法进入重置流程。', 'The master password is incorrect.'], ['账户重置失败，请重新验证万能密码。', 'Account reset failed. Verify the master password and try again.'],
  ['保存失败', 'Save failed'], ['下次登录将显示新的用户名。', 'The new username will be used at the next sign-in.'],
  ['浅色模式', 'Light mode'], ['深色模式', 'Dark mode'], ['切换到浅色模式', 'Switch to light mode'], ['切换到深色模式', 'Switch to dark mode'],
  ['刷新完成', 'Refresh complete'], ['刷新失败', 'Refresh failed'], ['业务数据读取失败', 'Failed to load business data'], ['页面已从本地业务数据库重新读取。', 'The page was reloaded from the local business database.'],
  ['正在读取', 'Loading'], ['暂无记录', 'No records yet'], ['暂无时间', 'No time'], ['未设置', 'Not set'], ['未填写', 'Not provided'], ['未知', 'Unknown'],
  ['查看', 'View'], ['编辑', 'Edit'], ['删除', 'Delete'], ['更多', 'More'], ['预览', 'Preview'], ['下载', 'Download'], ['重试', 'Retry'], ['关闭', 'Close'],
  ['取消', 'Cancel'], ['保存', 'Save'], ['应用', 'Apply'], ['刷新', 'Refresh'], ['新增', 'Add'], ['创建', 'Create'], ['导出', 'Export'], ['导入', 'Import'],
  ['搜索', 'Search'], ['重置筛选', 'Reset filters'], ['全部状态', 'All statuses'], ['全部类型', 'All types'], ['操作', 'Actions'], ['状态', 'Status'], ['来源', 'Source'],
  ['更新时间', 'Updated'], ['最近更新', 'Recently updated'], ['公司名称', 'Company name'], ['名称', 'Name'], ['备注', 'Notes'], ['电话', 'Phone'], ['联系人', 'Contact'], ['邮件', 'Email'],
  ['邮箱', 'Email'], ['网站', 'Website'], ['国家', 'Country'], ['城市', 'City'], ['客户', 'Customer'], ['客户类型', 'Customer type'], ['负责人', 'Owner'], ['订单数', 'Orders'],
  ['累计金额', 'Total value'], ['评级', 'Rating'], ['产品', 'Product'], ['规格', 'Specification'], ['报价', 'Quote'], ['文件名', 'File name'], ['文件', 'File'], ['大小', 'Size'],
  ['模板', 'Template'], ['版本', 'Version'], ['类型', 'Type'], ['金额', 'Amount'], ['数量', 'Quantity'], ['日期', 'Date'], ['交付日期', 'Delivery date'], ['订单编号', 'Order ID'],
  ['订单', 'Order'], ['来源报价', 'Source quote'], ['产品编码', 'Product code'], ['产品名称', 'Product name'], ['类别', 'Category'], ['销售价', 'Sale price'], ['库存', 'Stock'],
  ['供应商', 'Supplier'], ['公司', 'Company'], ['电话', 'Phone'], ['联系人', 'Contact'], ['文件总数', 'Total files'], ['已建立索引', 'Indexed'], ['待处理/确认', 'Pending/review'], ['本地占用', 'Local storage'],
  ['数据分类', 'Data categories'], ['最近文件', 'Recent files'], ['标签管理', 'Manage tags'], ['单据编号', 'Document ID'], ['关联订单', 'Related order'], ['使用模板', 'Template used'], ['最近更新', 'Recently updated'],
  ['行业新闻', 'Industry news'], ['新闻设置', 'News settings'], ['推荐设置', 'Recommendation settings'], ['为你推荐', 'Recommended for you'], ['同步刷新', 'Sync refresh'], ['同步中', 'Syncing'], ['更多', 'More'], ['收起', 'Collapse'],
  ['暂无有效推荐。', 'No valid recommendations.'], ['暂无有效行业新闻。', 'No valid industry news.'], ['请调整搜索或状态筛选。', 'Adjust the search or status filter.'], ['请调整搜索条件。', 'Adjust the search criteria.'],
  ['通道', 'Channel'], ['通道绑定', 'Channel binding'], ['账号', 'Account'], ['账户', 'Account'], ['已绑定账号', 'Bound accounts'], ['绑定方式', 'Binding method'], ['扫码授权', 'QR authorization'],
  ['账号配置', 'Account setup'], ['账号标识', 'Account ID'], ['默认账号为 default。', 'The default account is default.'], ['配置', 'Configure'], ['扫码绑定', 'Scan to bind'], ['登录绑定', 'Login binding'],
  ['重新绑定', 'Rebind'], ['测试连接', 'Test connection'], ['启用', 'Enable'], ['停用', 'Disable'], ['已启用', 'Enabled'], ['已停用', 'Disabled'], ['内置', 'Bundled'], ['未启用', 'Disabled'],
  ['已安装', 'Installed'], ['未安装', 'Not installed'], ['安装', 'Install'], ['卸载', 'Uninstall'], ['安装中', 'Installing'], ['卸载中', 'Uninstalling'], ['处理中', 'Working'], ['绑定中', 'Binding'],
  ['正在处理，请稍候。', 'Processing, please wait.'], ['通道已启用', 'Channel enabled'], ['通道已停用', 'Channel disabled'], ['通道安装完成', 'Channel installed'], ['通道安装失败', 'Channel install failed'],
  ['通道配置已保存', 'Channel configuration saved'], ['通道配置失败', 'Channel configuration failed'], ['绑定已删除', 'Binding deleted'], ['删除绑定失败', 'Failed to delete binding'], ['已连接', 'Connected'], ['已配置', 'Configured'],
  ['可绑定', 'Bindable'], ['绑定异常', 'Binding error'], ['通道异常', 'Channel error'], ['运行中', 'Running'], ['未配置', 'Not configured'], ['状态查询失败', 'Status query failed'],
  ['通道账号已配置，并已确认与服务建立连接。', 'The channel account is configured and connected to the service.'], ['通道账号已写入 OpenClaw，但当前尚未确认连接。', 'The channel account was written to OpenClaw but is not confirmed as connected yet.'],
  ['通道包已存在，但 OpenClaw 配置中尚未启用。', 'The channel package exists but is not enabled in OpenClaw.'], ['通道已启用但尚未绑定账号。', 'The channel is enabled but no account is bound yet.'],
  ['通道定制化 Skill', 'Channel skills'], ['配置通道入站授权，并管理 OpenClaw 实际 Skill。', 'Configure inbound channel authorization and manage OpenClaw skills.'], ['新增路由', 'New route'],
  ['尚未配置入站路由。', 'No inbound routes configured.'], ['暂无通道 Skill 会话。', 'No channel skill sessions.'], ['发送人', 'Senders'], ['会话', 'Chats'], ['默认 Agent', 'Default agent'],
  ['允许的发送人', 'Allowed senders'], ['允许的会话', 'Allowed chats'], ['启用该路由', 'Enable this route'], ['编辑通道 Skill 路由', 'Edit channel skill route'], ['新增通道 Skill 路由', 'New channel skill route'],
  ['通道绑定 / 入站授权', 'Channel binding / inbound authorization'], ['路由信息不完整', 'Incomplete route'], ['Skill 路由已保存', 'Skill route saved'], ['Skill 路由保存失败', 'Failed to save skill route'],
  ['路由已启用', 'Route enabled'], ['路由已停用', 'Route disabled'], ['路由状态更新失败', 'Failed to update route status'], ['路由已删除', 'Route deleted'], ['路由删除失败', 'Failed to delete route'],
  ['定时任务', 'Scheduled tasks'], ['调度器已启用', 'Scheduler enabled'], ['调度器已停用', 'Scheduler disabled'], ['调度器状态未知', 'Scheduler status unknown'], ['任务调度', 'Schedule'], ['最近执行', 'Last run'], ['下次调度', 'Next run'],
  ['立即执行', 'Run now'], ['运行记录', 'Run history'], ['开启', 'Enable'], ['关闭', 'Disable'], ['共', 'Total '], ['个任务', ' tasks'], ['个内置任务', ' built-in tasks'], ['个已开启', ' enabled'],
  ['正在读取 OpenClaw 定时任务', 'Loading OpenClaw scheduled tasks'], ['正在复核调度器、内置任务和运行状态。', 'Checking the scheduler, built-in tasks and runtime status.'], ['未读取到定时任务。', 'No scheduled tasks found.'],
  ['模型设置', 'LLM settings'], ['通道绑定', 'Channel binding'], ['邮箱配置', 'Email setup'], ['系统信息', 'System info'], ['版本升级', 'Upgrade'], ['智能体备份', 'Agent backup'], ['正在读取 OpenClaw 通道目录', 'Loading OpenClaw channel catalog'],
  ['正在读取 OpenClaw 模型目录', 'Loading OpenClaw model catalog'], ['通道读取失败', 'Channel load failed'], ['请重试；如果仍失败，请检查 OpenClaw CLI 和服务状态。', 'Retry; if it still fails, check the OpenClaw CLI and service status.'],
  ['暂无可用通道', 'No channels available'], ['正在生成二维码...', 'Generating QR code...'], ['二维码', 'QR code'], ['自动生成', 'Auto-generated'], ['二维码只在本次绑定会话内有效。', 'The QR code is only valid for this binding session.'],
  ['等待微信扫码确认', 'Waiting for WeChat scan confirmation'], ['请使用微信扫描二维码确认登录', 'Scan the QR code with WeChat to confirm login'], ['微信已绑定，OpenClaw 配置已更新', 'WeChat is bound and the OpenClaw configuration was updated'], ['微信登录失败', 'WeChat login failed'],
  ['请使用微信扫描并确认登录', 'Scan with WeChat and confirm login'], ['请使用飞书移动端扫描', 'Use the Feishu mobile app to scan'], ['自动检查中', 'Auto-checking'], ['有效期至', 'Expires at'], ['区域', 'Region'],
  ['飞书已绑定，OpenClaw 配置和网关已更新', 'Feishu is bound and the OpenClaw configuration and gateway were updated'],
  ['OpenClaw 通道插件已安装并启用。现在可以继续配置绑定。', 'The OpenClaw channel plugin was installed and enabled. You can configure a binding now.'],
  ['OpenClaw 通道状态已更新。', 'The OpenClaw channel state was updated.'],
  ['通道插件当前未安装', 'The channel plugin is not installed'],
  ['内置通道不能删除，已停用并通过 OpenClaw 目录复核', 'Bundled channels cannot be removed; the channel was disabled and verified in the OpenClaw catalog'],
  ['通道插件已卸载并通过 OpenClaw 目录复核', 'The channel plugin was removed and verified in the OpenClaw catalog'],
  ['邮箱连接已保存。', 'Mailbox connection saved.'], ['尚未配置邮箱。', 'No mailbox is configured.'], ['SMTP 连通性测试成功', 'SMTP connectivity test passed'], ['SMTP 连通性测试失败', 'SMTP connectivity test failed'], ['测试 IMAP 登录', 'Test IMAP login'], ['发送邮件', 'Send email'],
  ['邮件已被 SMTP 服务接收，等待服务商投递', 'The message was accepted by the SMTP service and is awaiting provider delivery.'],
  ['邮箱凭据无法解密，请重新授权邮箱', 'Mailbox credentials could not be decrypted. Authorize the mailbox again.'], ['邮箱凭据密钥不存在，请重新授权邮箱', 'The mailbox credential key is missing. Authorize the mailbox again.'],
  ['邮箱凭据密钥格式无效，请重新授权邮箱', 'The mailbox credential key is invalid. Authorize the mailbox again.'], ['该邮箱尚未完成 OpenClaw 安全授权', 'This mailbox has not completed secure OpenClaw authorization.'],
  ['邮箱智能体账号不存在，请先配置账号', 'The Email Agent account was not found. Configure it first.'], ['邮箱智能体账号已不存在', 'The Email Agent account no longer exists.'],
  ['请填写收件和发件授权码；如果两者相同，可选择共用授权码', 'Enter incoming and outgoing credentials, or choose to share one credential.'], ['邮箱地址格式无效', 'The email address is invalid.'],
  ['邮箱地址不能为空', 'The email address is required.'], ['邮箱用户名不能为空', 'The username is required.'], ['用户名不能为空', 'The username is required.'], ['邮箱账号名称不能超过 99 个字符', 'The account label must not exceed 99 characters.'], ['邮箱地址长度不能超过 254 个字符', 'The email address must not exceed 254 characters.'], ['邮箱用户名不能超过 254 个字符', 'The mailbox username must not exceed 254 characters.'], ['IMAP 主机名不能超过 253 个字符', 'The IMAP hostname must not exceed 253 characters.'], ['SMTP 主机名不能超过 253 个字符', 'The SMTP hostname must not exceed 253 characters.'], ['IMAP 主机不能为空', 'The IMAP host is required.'], ['SMTP 主机不能为空', 'The SMTP host is required.'], ['邮箱地址格式无效', 'The email address is invalid.'], ['IMAP 端口无效', 'The IMAP port is invalid.'], ['SMTP 端口无效', 'The SMTP port is invalid.'], ['IMAP 安全方式仅支持 TLS、STARTTLS 或无加密', 'IMAP security must be TLS, STARTTLS, or None.'], ['SMTP 安全方式仅支持 TLS、STARTTLS 或无加密', 'SMTP security must be TLS, STARTTLS, or None.'], ['请完整填写 IMAP 和 SMTP 服务器及账号', 'Complete the IMAP and SMTP server and account fields.'], ['邮箱服务器端口无效', 'The mail server port is invalid.'],
  ['邮箱账号标识无效', 'The mailbox identifier is invalid.'], ['OpenClaw 邮箱授权不存在', 'The OpenClaw mailbox authorization does not exist.'], ['不支持的邮箱凭据文件版本', 'The mailbox credential file version is not supported.'],
  ['邮箱授权已验证，但加密保存失败', 'Authorization succeeded, but encrypted storage failed'], ['邮箱凭据文件格式无效', 'The mailbox credential file is invalid'],
  ['邮箱连接验证成功，但验证状态加密保存失败', 'Mailbox verification succeeded, but the verified state could not be stored securely'],
  ['IMAP 收件连接验证成功', 'IMAP receiving verification succeeded'], ['SMTP 发件鉴权验证成功', 'SMTP authentication succeeded'], ['授权码或密码不正确', 'The authorization code or password is incorrect'],
  ['服务器触发了安全风控，请在邮箱服务商页面完成安全验证或更换允许的网络后重试', 'The provider blocked the login for security. Complete provider verification or retry from an allowed network.'],
  ['授权码或密码不正确，请重新输入服务商生成的授权码', 'The credential is incorrect. Enter a new authorization code from your mail provider.'], ['服务尚未在邮箱服务商中启用', 'The service is not enabled by the mail provider.'],
  ['连接超时，请检查网络、DNS 和服务器地址', 'Connection timed out. Check the network, DNS, and server address.'], ['服务器不可达，请检查网络、DNS、主机和端口', 'The server is unreachable. Check the network, DNS, host, and port.'],
  ['模型 API Key 或模型权限真实调用验证失败', 'Real API key or model-permission validation failed'], ['验证失败', 'verification failed'], ['邮箱凭据内容格式无效', 'The mailbox credential payload is invalid.'], ['邮箱凭据随机数格式无效', 'The mailbox credential nonce is invalid.'], ['邮箱凭据密文格式无效', 'The mailbox credential ciphertext is invalid.'],
  ['模型配置已删除', 'Model configuration deleted'], ['模型配置删除失败', 'Model configuration deletion failed'], ['账户保存失败。', 'Account save failed.'],
  ['配置已保存。连通性和模型权限请点击“测试连通性”单独验证。', 'Configuration saved. Test connectivity separately to verify connectivity and model permissions.'],
  ['配置已保存。连通性和模型权限请点击"测试连通性"单独验证。', 'Configuration saved. Test connectivity separately to verify connectivity and model permissions.'],
  ['保存 SMTP', 'Save SMTP'], ['模型真实调用通过', 'Real model call passed'], ['模型真实调用未通过', 'Real model call failed'], ['测试通过', 'Tested'], ['测试失败', 'Failed'], ['未测试', 'Untested'], ['默认', 'Default'], ['设为默认', 'Set default'],
  ['验证并保存', 'Validate'], ['保存设置', 'Save settings'], ['保存中', 'Saving'], ['发送中', 'Sending'], ['测试中', 'Testing'], ['检测中', 'Testing'], ['正常', 'OK'], ['异常', 'Error'],
  ['已暂停', 'Paused'], ['数据已更新', 'Data updated'], ['正在整理', 'Processing'], ['待人工复核', 'Needs review'], ['更新失败', 'Update failed'], ['等待首次执行', 'Waiting for first run'], ['格式待复核', 'Format needs review'],
  ['今日待办', 'Today\'s tasks'], ['今日会议', 'Today\'s meetings'], ['今日处理文档', 'Documents processed today'], ['进行中订单', 'Orders in progress'], ['今日对话', 'Conversations today'], ['行业资讯', 'Industry news'],
  ['今日业务摘要', 'Today\'s business summary'], ['行业信息和业务进展，按你的关注条件持续更新', 'Industry intelligence and business progress updated for your watchlist'], ['订阅已开启', 'Subscription enabled'], ['订阅已暂停', 'Subscription paused'], ['不会自动更新', 'No automatic updates'], ['自动更新状态', 'Automatic update status'],
  ['展示规则', 'Display rules'], ['媒体来源表暂未加载', 'Media source list is not loaded'], ['自定义来源', 'Custom sources'], ['关注国家', 'Countries of interest'], ['关注主题', 'Topics of interest'], ['获取频率', 'Fetch frequency'], ['每次获取数量', 'Items per fetch'], ['每次展示数量', 'Items to display'],
  ['智能体 Token 测试统计', 'Agent token test statistics'], ['累计 Token', 'Total tokens'], ['输入 Token', 'Input tokens'], ['输出 Token', 'Output tokens'], ['最近一次请求', 'Latest request'], ['清空测试统计', 'Clear test statistics'], ['暂无 Token 统计', 'No token statistics'],
  ['智能体数据备份', 'Agent backup'], ['立即备份', 'Back up now'], ['版本升级', 'Upgrade'], ['离线升级', 'Offline upgrade'], ['当前版本', 'Current version'], ['运行正常', 'Running'], ['升级保护', 'Upgrade protection'], ['导入离线升级包', 'Import offline package'],
  ['记忆管理', 'Memory management'], ['默认记忆', 'Built-in memory'], ['插件记忆', 'Plugin memory'], ['待配置', 'Review'], ['安装记忆插件', 'Install memory plugin'], ['Skill 技能', 'Skills'], ['读取列表', 'Refresh'], ['安装 Skill', 'Install skill'],
];

function localizeEnglishValue(value) {
  if (state.lang !== 'en' || !value) return value;
  let output = String(value);
  for (const [zh, en] of englishUITranslations) {
    // Short labels are translated only when the whole node is the label. This
    // prevents a customer's Chinese name or a product value from being
    // rewritten merely because it contains a common word such as "客户".
    if (zh.length <= 3) {
      if (output.trim() === zh) output = output.replace(zh, en);
      continue;
    }
    output = output.split(zh).join(en);
  }
  return output;
}

function applyEnglishUI(root) {
  if (state.lang !== 'en' || !root) return;
  const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
  const nodes = [];
  while (walker.nextNode()) nodes.push(walker.currentNode);
  for (const node of nodes) {
    const parent = node.parentElement;
    if (!parent || ['SCRIPT', 'STYLE', 'TEXTAREA'].includes(parent.tagName)) continue;
    const semantic = parent.closest('label,button,th,h1,h2,h3,h4,h5,p,small,.badge,.setting-copy,.page-intro,.panel-head,.section-head');
    node.nodeValue = semantic ? localizeEnglishValue(node.nodeValue).replace(/共\s*(\d+)\s*条/g, 'Total $1') : localizeEnglishValue(node.nodeValue);
  }
  root.querySelectorAll?.('[placeholder], [title], [aria-label], [alt]').forEach(element => {
    for (const attribute of ['placeholder', 'title', 'aria-label', 'alt']) {
      if (element.hasAttribute(attribute)) element.setAttribute(attribute, localizeEnglishValue(element.getAttribute(attribute)));
    }
  });
}

function pageLabel(page) {
  const meta = pageMeta[page] || pageMeta.model;
  return meta[state.lang] || meta.zh || page;
}

function pageEyebrow(page) {
  const meta = pageMeta[page] || pageMeta.model;
  return meta.eyebrow?.[state.lang] || meta.eyebrow?.zh || '';
}

function pageEmoji(page) {
  return (pageMeta[page] || pageMeta.model).emoji || '';
}

function syncNavigationLabels() {
  document.querySelectorAll('.nav-item[data-page]').forEach(item => {
    const page = item.dataset.page;
    const label = item.querySelector('span:last-child');
    const emoji = item.querySelector('.nav-emoji');
    if (label) label.textContent = pageLabel(page);
    if (emoji) emoji.textContent = pageEmoji(page);
  });
}

function syncSetupProgress() {
  // Configuration progress is intentionally not displayed in this appliance UI.
}

function syncPageHeading() {
  const pageTitle = document.getElementById('pageTitle');
  const pageEyebrowNode = document.getElementById('pageEyebrow');
  if (pageTitle) pageTitle.textContent = `${pageEmoji(state.page)} ${pageLabel(state.page)}`.trim();
  if (pageEyebrowNode) pageEyebrowNode.textContent = pageEyebrow(state.page);
}

function isSettingsPage(tab) {
  return state.page === tab || (state.page === 'settings' && state.settingsTab === tab);
}

function openClawModuleUsable(module='') {
  // OpenClaw's native UI remains useful for initial configuration, even before
  // A100 has recorded a successful default-model probe.
  return true;
}

function renderOpenClawEntry(module='', variant='small') {
  // The appliance has one global OpenClaw entry in the top bar. Module cards
  // remain configuration surfaces and must not duplicate that navigation.
  if (module) return '';
  if (!openClawModuleUsable(module)) return '';
  const label = text('进入 OpenClaw', 'Open OpenClaw');
  return `<button class="button primary ${variant}" data-action="open-openclaw">${icon('external-link')}${label}</button>`;
}

function syncOpenClawTopbarEntry() {
  const target = document.getElementById('openClawTopbarEntry');
  if (!target) return;
  target.innerHTML = renderOpenClawEntry('', 'topbar-openclaw');
  applyIcons();
}

function currentOpenClawDashboardURL() {
  const status = state.openClawStatus || {};
  const healthOpenClaw = state.systemHealth?.openclaw || {};
  const port = Number(status.port || healthOpenClaw.port || 18789);
  const explicit = String(status.dashboardUrl || healthOpenClaw.dashboardUrl || '').trim();
  if (explicit) return explicit;
  const host = location.hostname || '127.0.0.1';
  return `${location.protocol || 'http:'}//${host}:${Number.isFinite(port) && port > 0 ? port : 18789}/`;
}

async function openOpenClawDashboard() {
  // Open a user-initiated blank tab first, then navigate it to the canonical
  // dashboard returned by the backend. This avoids popup blocking while making
  // every entry point use exactly the same URL/token source.
  const popup = window.open('about:blank', '_blank');
  if (popup) {
    try { popup.opener = null; } catch { /* best effort */ }
  }
  let url = '';
  try {
    const dashboard = await apiFetch(`/api/v1/openclaw/dashboard?lang=${encodeURIComponent(state.lang==='en'?'en':'zh')}`);
    if (dashboard?.modelConfigurationRequired) {
	  if (popup) popup.close();
	  setPage('model');
      toast(
        text('尚未配置模型', 'No model configured'),
		text('当前 OpenClaw 尚未配置模型，请先配置模型后再进入。', 'OpenClaw has no configured model. Configure a model before opening it.'),
        'info',
      );
	  return;
    }
    url = safeExternalURL(dashboard?.browserUrl || dashboard?.url || dashboard?.httpUrl || '');
  } catch (error) {
	if (error.code === 'OPENCLAW_STARTING' || error.code === 'OPENCLAW_RESTARTING' || error.code === 'OPENCLAW_CONTROL_UNAVAILABLE' || error.code === 'OPENCLAW_FAILED') {
	  if (popup) popup.close();
	  const restarting = error.code === 'OPENCLAW_RESTARTING';
	  toast(
	    error.code === 'OPENCLAW_FAILED' ? text('OpenClaw 启动失败', 'OpenClaw failed to start') : error.code === 'OPENCLAW_CONTROL_UNAVAILABLE' ? text('Gateway 控制连接未恢复', 'Gateway control connection is unavailable') : restarting ? text('OpenClaw 正在重启', 'OpenClaw is restarting') : text('OpenClaw 正在启动', 'OpenClaw is starting'),
	    error.message,
	    'warning',
	  );
	  monitorOpenClawOperationState();
	  return;
	}
    toast(text('OpenClaw 入口令牌获取失败', 'OpenClaw dashboard token failed'), text('将尝试打开本地控制台地址。', 'Trying the local dashboard URL instead.'), 'warning');
  }
  if (!url) {
    await loadOpenClawStatus(true).catch(() => null);
    url = safeExternalURL(currentOpenClawDashboardURL());
  }
  if (popup && url) {
    try { popup.location.replace(url); } catch { popup.location.href = url; }
  } else if (url) {
    window.open(url, '_blank', 'noopener');
  } else if (popup) {
    popup.close();
    toast(text('OpenClaw 暂不可用', 'OpenClaw is unavailable'), text('请先启动 OpenClaw Gateway 后重试。', 'Start the OpenClaw Gateway and try again.'), 'warning');
  }
}

async function apiFetch(path, options = {}) {
  const headers = { Accept: 'application/json', ...(options.headers || {}) };
  if (options.body && !(options.body instanceof FormData)) headers['Content-Type'] = 'application/json';
  if (options.method && options.method !== 'GET') headers['X-STA100-Request'] = '1';
  const response = await fetch(path, { ...options, headers });
  let data = null;
  try { data = await response.json(); } catch { data = null; }
  if (!response.ok) {
    let message = data?.error?.message || `请求失败 (${response.status})`;
    if (state.lang === 'en') {
      const translations = {
        '管理员授权已取消；升级未开始，可以重新确认安装': 'Administrator authorization was cancelled. The upgrade did not start; you can confirm again.',
        '升级授权工具不可用；请检查完整 Deb 安装和 sudo 配置': 'The upgrade authorization tool is unavailable. Check the full Deb installation and sudo configuration.',
        '当前安装用户未获得离线升级权限；请重新安装完整 Deb 后重试': 'The current installation user is not authorized for offline upgrades. Reinstall the full Deb package and try again.',
        '升级服务启动失败；请检查 A100 Web 日志中的错误码和失败阶段': 'The upgrade helper failed to start. Check the error code and stage in the A100 Web log.',
        '升级服务无权访问 .upgrade/state；请检查安装目录权限及管理员授权': 'The upgrade helper cannot access .upgrade/state. Check installation permissions and administrator authorization.',
        '升级状态无法写入；请检查磁盘空间及 .upgrade/state 权限': 'Cannot write upgrade state. Check disk space and .upgrade/state permissions.',
        '安装身份记录缺失或无效；升级未开始，请重新安装支持离线升级的完整 Deb': 'The installation identity is missing or invalid. Reinstall a full Deb that supports offline upgrades.',
        '已有升级事务正在执行或需要恢复；请查看升级状态和日志，不要重复安装': 'An upgrade is active or needs recovery. Check its status and log before starting another upgrade.',
        '无法确认当前 A100 Web 进程归属；升级未开始，请检查 Web 日志': 'Cannot verify ownership of the running A100 Web process. The upgrade did not start; check the Web log.',
        '升级服务无法读取导入的包；请检查 .upgrade/incoming 权限后重新导入': 'The helper cannot read the imported package. Check .upgrade/incoming permissions and import it again.',
        '独立升级任务无法启动；请检查 .upgrade/state/upgrade-helper.log': 'Cannot start the independent upgrade worker. Check .upgrade/state/upgrade-helper.log.',
		'离线升级包校验失败：升级包大小无效': 'Offline upgrade package validation failed: package size is invalid.',
		'离线升级包校验失败：升级包格式不受支持': 'Offline upgrade package validation failed: unsupported package format.',
		'离线升级包校验失败：升级包签名校验失败': 'Offline upgrade package validation failed: signature verification failed.',
		'离线升级包校验失败：升级包架构与当前设备不匹配': 'Offline upgrade package validation failed: package architecture does not match this device.',
		'离线升级包校验失败：升级包客户配置与当前安装不匹配': 'Offline upgrade package validation failed: customer profile does not match this installation.',
		'离线升级包校验失败：升级包与当前本地工具协议不兼容': 'Offline upgrade package validation failed: incompatible local tool protocol.',
		'离线升级包校验失败：升级包摘要校验失败': 'Offline upgrade package validation failed: checksum verification failed.',
		'离线升级包校验失败：升级包内容无效': 'Offline upgrade package validation failed: invalid package contents.',
		'离线升级包校验失败：升级包校验失败，请确认选择的是完整且匹配当前设备的离线升级包': 'Offline upgrade package validation failed. Confirm that the selected offline package is complete and matches this device.',
        '未安装 sudo 或升级组件；请重新安装完整 Deb': 'sudo or an upgrade component is missing. Reinstall the full Deb package.',
        'OpenClaw 还原失败，请检查管理员授权、磁盘空间及 logs/openclaw-restore.log；不会使用旧配置恢复': 'OpenClaw restore failed. Check administrator authorization, disk space, and logs/openclaw-restore.log. Old configuration is never restored.',
        'OpenClaw 调用失败，请检查 Gateway、模型配置或账户额度': 'OpenClaw request failed. Check the Gateway, model configuration, or account quota.',
		'OpenClaw 正在启动，请等待启动完成后再操作': 'OpenClaw is starting. Wait for startup to complete before continuing.',
		'OpenClaw 正在重启，请等待重启完成后再操作': 'OpenClaw is restarting. Wait for the restart to complete before continuing.',
		'OpenClaw 启动失败，请在系统页面查看状态或重启': 'OpenClaw failed to start. Check its state or restart it from the System page.',
		'已有 OpenClaw 操作正在处理，请等待完成后重试': 'Another OpenClaw operation is in progress. Wait for it to finish and try again.',
        'API Key 格式无效': 'Invalid API key format.',
        '模型配置删除失败': 'Model configuration deletion failed.',
      };
      const upgradeMessagesByCode = {
        API_NOT_FOUND: 'The offline upgrade endpoint is unavailable.',
        UPGRADE_IN_PROGRESS: 'The system is upgrading. Wait until the upgrade finishes before performing other actions.',
        UPGRADE_STATE_INVALID: 'The upgrade state is invalid. Run the upgrade recovery command before trying again.',
        UPGRADE_VERSION_DRIFT: 'The on-disk program, running program, or installation record versions do not match. Restart A100 or complete Deb installation recovery before upgrading.',
        UPGRADE_PENDING_IMPORT: 'A verified upgrade package is already waiting. Install or cancel it before importing another package.',
        UPGRADE_IMPORT_SPACE_INSUFFICIENT: 'Insufficient disk space to import the upgrade package safely.',
        UPGRADE_PACKAGE_REQUIRED: 'Choose a valid .zip offline upgrade package.',
        UPGRADE_PACKAGE_TYPE_INVALID: 'The offline upgrade package must be a .zip file.',
        UPGRADE_PACKAGE_TOO_LARGE: 'The offline upgrade package exceeds the allowed size.',
        UPGRADE_IMPORT_WRITE_FAILED: 'Cannot write the upgrade package. Check disk space and directory permissions.',
        UPGRADE_PACKAGE_REJECTED: 'Offline upgrade package validation failed. Confirm that the selected package is complete and matches this device.',
        UPGRADE_UPLOAD_INVALID: 'The upgrade package identifier is invalid.',
        UPGRADE_TRANSACTION_ACTIVE: 'This upgrade package has entered installation and cannot be cancelled.',
        UPGRADE_PACKAGE_NOT_FOUND: 'The verified upgrade package was not found. Import it again.',
        UPGRADE_HELPER_START_TIMEOUT: 'Administrator authorization or upgrade service startup timed out. The upgrade did not start; check the upgrade log and try again.',
        UPGRADE_HELPER_START_FAILED: 'The upgrade helper could not start. Check the error code and failed stage in the A100 Web log.',
        UPGRADE_WEB_IDENTITY_INVALID: 'Cannot verify ownership of the running A100 Web process. The upgrade did not start; check the A100 Web log.',
        UPGRADE_INSTALLATION_INVALID: 'The installation identity is missing or invalid. Reinstall a full Deb package that supports offline upgrades.',
        UPGRADE_PACKAGE_UNAVAILABLE: 'The upgrade helper cannot read the imported package. Check .upgrade/incoming permissions and import it again.',
        UPGRADE_STATE_PERMISSION_DENIED: 'The upgrade helper cannot access .upgrade/state. Check installation permissions and administrator authorization.',
        UPGRADE_STATE_WRITE_FAILED: 'Cannot write upgrade state. Check disk space and .upgrade/state permissions.',
        UPGRADE_TRANSACTION_CONFLICT: 'An upgrade is active or needs recovery. Check its status and log before starting another upgrade.',
        UPGRADE_WORKER_START_FAILED: 'Cannot start the independent upgrade worker. Check .upgrade/state/upgrade-helper.log.',
        UPGRADE_AUTH_EXECUTABLE_MISSING: 'sudo or an upgrade component is missing. Reinstall the full Deb package.',
        UPGRADE_SUDO_NOT_AUTHORIZED: 'The installation user is not authorized for offline upgrades. Reinstall the full Deb package and try again.',
        UPGRADE_AUTH_CANCELLED: 'Administrator authorization was cancelled. The upgrade did not start; you can confirm again.',
        UPGRADE_AUTH_UNAVAILABLE: 'The upgrade authorization tool is unavailable. Check the full Deb installation and sudo configuration.',
		UPGRADE_UNAVAILABLE: 'Offline upgrade service is unavailable. Check the A100 installation and upgrade log.',
		MODEL_TOKEN_PLAN_LIMIT: 'Token Plan usage limit reached. Upgrade your Token Plan or purchase credits to continue. (2056)',
		MODEL_QUOTA_EXHAUSTED: 'The provider account has insufficient balance or quota. Top up or use another credential.',
      };
      message = translations[message] || upgradeMessagesByCode[data?.error?.code] || localizeEnglishValue(message);
    }
	const error = new Error(message);
	error.code = data?.error?.code || '';
	error.status = response.status;
	error.details = data?.error || null;
	throw error;
  }
  return data;
}

async function initBranding() {
  try {
    const response = await fetch('/api/branding', { headers: { Accept: 'application/json' } });
    if (!response.ok) throw new Error(`HTTP ${response.status}`);
    const branding = await response.json();
    state.branding = {
      ...state.branding,
      ...(branding && typeof branding === 'object' ? branding : {}),
    };
    applyBranding();
    if (!document.getElementById('appShell')?.hidden && state.page === 'system') renderPage();
  } catch (error) {
    console.warn('branding load failed', error);
  }
}

function applyBranding() {
  const logoAsset = String(state.branding?.logoAsset || 'assets/anfu-icon.png');
  document.querySelectorAll('[data-brand-logo]').forEach(image => {
    image.src = logoAsset;
  });
  const favicon = document.getElementById('brandFavicon');
  if (favicon) {
    favicon.href = logoAsset;
    favicon.type = /\.png$/i.test(logoAsset) ? 'image/png' : 'image/jpeg';
  }
}

function replaceRecords(target, records) {
  target.splice(0, target.length, ...(Array.isArray(records) ? records : []));
}

function upsertRecord(records, record) {
  const index = records.findIndex(item => item.id === record.id);
  if (index >= 0) records.splice(index, 1, record);
  else records.unshift(record);
}

function removeRecord(records, id) {
  const index = records.findIndex(item => item.id === id);
  if (index >= 0) records.splice(index, 1);
}

async function loadNewsMediaCatalog() {
  if (state.newsMediaCatalog.length) return;
  try {
    const data = await fetch('assets/bicycle-media-sources.json', { headers: { Accept: 'application/json' } }).then(response => {
      if (!response.ok) throw new Error(`HTTP ${response.status}`);
      return response.json();
    });
    state.newsMediaCatalog = Array.isArray(data.items) ? data.items : [];
  } catch (error) {
    state.newsMediaCatalog = [];
    console.warn('news media catalog load failed', error);
  }
}

async function loadBusinessData(force = false) {
  if (state.businessDataLoaded && !force) return;
  state.businessDataError = '';
  try {
    const data = await apiFetch('/api/v1/bootstrap');
    replaceRecords(customers, data.customers);
    replaceRecords(quotes, data.quotes);
    replaceRecords(orders, data.orders);
    replaceRecords(documents, data.documents);
    replaceRecords(products, data.products);
    replaceRecords(suppliers, data.suppliers);
    replaceRecords(files, data.files);
    replaceRecords(news, data.news);
    replaceRecords(recommendations, data.recommendations);
    replaceRecords(scheduledJobs, data.jobs);
    replaceRecords(leads, data.leads || []);
    await loadTasks(true);
    replaceRecords(unifiedSearchCustomers, []);
    replaceRecords(localDiscoveryLeads, []);
    const overview = data.overview || {};
    metrics.forEach(metric => {
      if (Number.isFinite(Number(overview[metric.key]))) metric.value = Number(overview[metric.key]);
    });
    state.overviewDataStatus = overview.dataStatus || '';
    state.overviewAutomation = data.automation || null;
    state.oemCategories = Array.isArray(data.oemCategories) ? data.oemCategories : [];
    applyPreferencesPayload(data.preferences || {});
    state.businessDataLoaded = true;
    renderPage();
  } catch (error) {
    state.businessDataError = error.message || text('业务数据读取失败', 'Failed to load business data');
    if (!state.refreshActions.has('refresh')) toast(text('业务数据读取失败', 'Failed to load business data'), error.message, 'warning');
  }
}

async function loadTasks(force = false) {
  if (state.tasksLoading || (!force && state.tasksLoaded)) return tasks;
  state.tasksLoading = true;
  try {
    const data = await apiFetch('/api/v1/tasks');
    replaceRecords(tasks, data.items || []);
    const metric = metrics.find(item => item.key === 'tasks');
    if (metric) {
      metric.value = tasks.filter(item => !['done', 'closed', 'completed'].includes(String(item.status || '').toLowerCase())).length;
    }
  } catch (error) {
    if (force) console.warn('task list load failed', error);
  } finally {
    state.tasksLoading = false;
    state.tasksLoaded = true;
  }
  return tasks;
}

function applyPreferencesPayload(preferences = {}) {
  state.subscription = preferences.recommendationEnabled ?? state.subscription;
  state.recommendationShowLimit = Number.isInteger(preferences.recommendationShowLimit) && preferences.recommendationShowLimit >= 1 && preferences.recommendationShowLimit <= 20 ? preferences.recommendationShowLimit : state.recommendationShowLimit;
  state.discoveryShowLimit = Number.isInteger(preferences.discoveryShowLimit) && preferences.discoveryShowLimit >= 1 && preferences.discoveryShowLimit <= 100 ? preferences.discoveryShowLimit : state.discoveryShowLimit;
  state.discoveryCountry = preferences.discoveryCountry || state.discoveryCountry;
  state.discoveryCities = Array.isArray(preferences.discoveryCities) && preferences.discoveryCities.length ? preferences.discoveryCities : [(discoveryCities[state.discoveryCountry] || [])[0] || ''].filter(Boolean);
  state.discoveryTypes = Array.isArray(preferences.discoveryTypes) && preferences.discoveryTypes.length ? preferences.discoveryTypes : ['Distributor'];
  state.newsFetchLimit = Number.isInteger(preferences.newsFetchLimit) && preferences.newsFetchLimit >= 1 && preferences.newsFetchLimit <= 100 ? preferences.newsFetchLimit : state.newsFetchLimit;
  state.newsShowLimit = preferences.newsShowLimit || state.newsShowLimit;
  state.newsFrequency = preferences.newsFrequency || state.newsFrequency;
  state.newsCountries = preferences.newsCountries || state.newsCountries;
  state.newsTopics = preferences.newsTopics || state.newsTopics;
  state.newsSources = preferences.newsSources || state.newsSources;
  state.newsMediaCategories = Array.isArray(preferences.newsMediaCategories) ? preferences.newsMediaCategories : state.newsMediaCategories;
  state.newsMediaIDs = Array.isArray(preferences.newsMediaIds) ? preferences.newsMediaIds : state.newsMediaIDs;
  state.newsCustomSources = preferences.newsCustomSources ?? state.newsCustomSources;
  if (!state.newsMediaIDs.length && !state.newsCustomSources && state.newsSources) state.newsCustomSources = state.newsSources;
  state.agentInternetAllowlists = preferences.agentAllowlists || state.agentInternetAllowlists;
  state.agentModelSelections = preferences.agentModelOverrides || state.agentModelSelections;
}

function currentPreferences() {
  return { recommendationEnabled:state.subscription, recommendationShowLimit:state.recommendationShowLimit, discoveryShowLimit:state.discoveryShowLimit, discoveryCountry:state.discoveryCountry, discoveryCities:state.discoveryCities, discoveryTypes:state.discoveryTypes, newsFetchLimit:state.newsFetchLimit, newsShowLimit:state.newsShowLimit, newsFrequency:state.newsFrequency, newsCountries:state.newsCountries, newsTopics:state.newsTopics, newsSources:state.newsSources, newsMediaCategories:state.newsMediaCategories, newsMediaIds:state.newsMediaIDs, newsCustomSources:state.newsCustomSources, agentAllowlists:state.agentInternetAllowlists, agentModelOverrides:state.agentModelSelections };
}

async function savePreferences() {
  const response = await apiFetch('/api/v1/settings/preferences',{method:'PATCH',body:JSON.stringify(currentPreferences())});
  applyPreferencesPayload(response.preferences || response || {});
  if (response.automation) state.overviewAutomation = response.automation;
  return response;
}

async function refreshBusinessData() {
  await Promise.all([loadBusinessData(true), loadTokenUsage()]);
}

function formatTokenCount(value) {
  return Number(value || 0).toLocaleString('zh-CN');
}

function applyTokenUsage(usage) {
  if (usage) state.tokenUsage = usage;
  const target = document.getElementById('tokenUsageTotal');
  if (target) target.textContent = formatTokenCount(state.tokenUsage?.total || 0);
}

async function loadTokenUsage() {
  state.tokenUsageError = '';
  try {
    applyTokenUsage(await apiFetch('/api/v1/agent-token-usage'));
  } catch (error) {
    state.tokenUsageError = error.message || text('Token 统计读取失败', 'Failed to load token usage');
    applyTokenUsage(null);
    if (!state.refreshActions.has('refresh-token-usage')) toast('Token 统计读取失败', error.message, 'warning');
  }
}

function openTokenUsage() {
  const usage = state.tokenUsage || {input:0,output:0,cacheRead:0,cacheWrite:0,total:0,calls:0,measuredCalls:0,unavailableCalls:0,currentRequestTotal:0,byAgent:[]};
  const agents = usage.byAgent || [];
  openModal({title:'智能体 Token 测试统计',eyebrow:'测试工具 / 实际模型用量',wide:true,body:`
    <div class="token-metrics">
      <div class="token-metric"><span>累计 Token</span><strong>${formatTokenCount(usage.total)}</strong></div>
      <div class="token-metric"><span>输入 Token</span><strong>${formatTokenCount(usage.input)}</strong></div>
      <div class="token-metric"><span>输出 Token</span><strong>${formatTokenCount(usage.output)}</strong></div>
      <div class="token-metric"><span>最近一次请求</span><strong>${formatTokenCount(usage.currentRequestTotal)}</strong></div>
    </div>
    <div class="token-test-note">该面板仅用于前期测试。统计值来自 OpenClaw 返回的模型 usage，不根据文本长度估算；缓存读取 ${formatTokenCount(usage.cacheRead)}，缓存写入 ${formatTokenCount(usage.cacheWrite)}。共 ${formatTokenCount(usage.calls)} 次 Agent 调用，其中 ${formatTokenCount(usage.measuredCalls)} 次返回有效用量，${formatTokenCount(usage.unavailableCalls)} 次未返回用量。</div>
    <div class="token-agent-list">
      <div class="token-agent-row header"><span>Agent</span><span>调用</span><span>输入</span><span>输出</span><span>总计</span></div>
      ${agents.length ? agents.map(item=>`<div class="token-agent-row"><strong>${escapeHTML(item.agentId)}</strong><span>${formatTokenCount(item.calls)}${item.unavailableCalls?` <small class="unavailable">(${formatTokenCount(item.unavailableCalls)} 未返回)</small>`:''}</span><span>${formatTokenCount(item.input)}</span><span>${formatTokenCount(item.output)}</span><span>${formatTokenCount(item.total)}</span></div>`).join('') : '<div class="empty-state"><div><h3>暂无 Token 统计</h3><p>完成一次可用的智能体调用后显示提供商返回的实际用量。</p></div></div>'}
    </div>`,footer:`<button class="button danger" data-action="clear-token-usage">${icon('trash-2')}清空测试统计</button>${refreshButton('refresh-token-usage',text('刷新','Refresh'))}<button class="button primary" data-action="close-modal">关闭</button>`});
}

async function clearTokenUsage() {
  if (!window.confirm('确定清空当前 Token 测试统计吗？该操作不会删除 Agent 会话。')) return;
  try {
    await apiFetch('/api/v1/agent-token-usage',{method:'DELETE'});
    await loadTokenUsage();
    closeModal();
    toast('Token 测试统计已清空','Agent 会话和业务数据未受影响。');
  } catch(error) { toast('清空失败',error.message,'warning'); }
}

async function runOEMMatch() {
  if (state.overviewPending.oem) {
    toast('上一次匹配仍在处理', '请等待上个消息完成再进行操作。', 'warning');
    return;
  }
  state.oemQuery=document.getElementById('oemQuery')?.value.trim()||'';
  state.oemCategory=document.getElementById('oemCategory')?.value||state.oemCategory;
  if(!state.oemQuery){toast('请输入匹配需求','产品、数量、市场或规格至少需要一项。','warning');return;}
  state.overviewPending.oem = true;
  renderPage();
  const target=document.getElementById('oemResults');if(target)target.innerHTML=`<div class="tool-empty">${icon('loader-circle')} 正在整理本地证据并调用专业智能体...</div>`;applyIcons();
  try {
    const result=await apiFetch('/api/v1/assistant/query',{method:'POST',body:JSON.stringify({page:'overview',feature:'oem-match',message:state.oemQuery,sessionKey:'sta100-overview-oem',context:{category:state.oemCategory==='全部'?'':state.oemCategory}})});
    state.assistantResults.oem=result;applyTokenUsage(result.tokenUsage);renderPage();toast(result.partial?'OEM 匹配返回部分结果':'OEM 匹配完成',`${result.usedAgents.length} 个 Agent 参与处理。`,result.partial?'warning':'success');
  } catch(error) { toast('OEM 匹配失败',error.message,'warning'); }
  finally {
    delete state.overviewPending.oem;
    if (state.page === 'overview') renderPage();
  }
}

async function runUnifiedCustomerSearch() {
  if (state.overviewPending.customerSearch) {
    toast('上一次搜索仍在处理', '请等待上个消息完成再进行操作。', 'warning');
    return;
  }
  state.customerSearchQuery=document.getElementById('unifiedCustomerQuery')?.value.trim()||'';
  state.customerHasContact=Boolean(document.getElementById('hasContactOnly')?.checked);
  state.overviewPending.customerSearch = true;
  renderPage();
  const target=document.getElementById('unifiedCustomerResults');if(target)target.innerHTML=`<div class="tool-empty">${icon('loader-circle')} 正在执行统一智能搜索...</div>`;applyIcons();
  try {
    state.customerSearchInternet=Boolean(document.getElementById('customerSearchInternet')?.checked);
    const result=await apiFetch('/api/v1/assistant/query',{method:'POST',body:JSON.stringify({page:'overview',feature:'customer-search',message:state.customerSearchQuery||'查询客户',sessionKey:'sta100-overview-customer-search',context:{hasContact:state.customerHasContact,includeInternet:state.customerSearchInternet}})});
    replaceRecords(unifiedSearchCustomers, result.items || []);state.assistantResults.customerSearch=result;applyTokenUsage(result.tokenUsage);renderPage();toast(result.partial?'客户搜索返回部分结果':'客户搜索完成',`返回 ${(result.items || []).length} 条记录，${(result.usedAgents || []).length} 个 Agent 参与。`,result.partial?'warning':'success');
  } catch(error) { toast('客户搜索失败',error.message,'warning'); }
  finally {
    delete state.overviewPending.customerSearch;
    if (state.page === 'overview') renderPage();
  }
}

async function runLocalDiscovery() {
  if (state.overviewPending.customerDiscovery) {
    toast('上一次客户发现仍在处理', '请等待上个消息完成再进行操作。', 'warning');
    return;
  }
  state.discoveryCountry=document.getElementById('discoveryCountry')?.value||state.discoveryCountry;
  const selectedCities=(state.discoveryCities||[]).join('、');
  const selectedTypes=(state.discoveryTypes||[]).join('、');
  const limitInput = document.getElementById('discoveryShowLimit');
  const limitText = limitInput?.value.trim() || String(state.discoveryShowLimit);
  const limit = Number(limitText);
  if (!/^\d+$/.test(limitText) || !Number.isInteger(limit) || limit < 1 || limit > 100) {
    limitInput?.setCustomValidity('返回数量必须是 1-100 的整数。');
    limitInput?.reportValidity();
    limitInput?.focus();
    toast('客户发现数量无效','请输入 1-100 的整数。','warning');
    return;
  }
  if (!(state.discoveryCities||[]).length) { toast('客户发现城市无效','请至少选择一个城市。','warning'); return; }
  if (!(state.discoveryTypes||[]).length) { toast('客户发现类型无效','请至少选择一个客户类型。','warning'); return; }
  state.discoveryShowLimit = limit;
  state.overviewPending.customerDiscovery = true;
  renderPage();
  const target=document.getElementById('localDiscoveryResults');if(target)target.innerHTML=`<div class="tool-empty">${icon('loader-circle')} 正在提交筛选条件并调用客户发现 Agent...</div>`;applyIcons();
  try {
    const message=`请根据以下硬性筛选条件发现客户线索：国家=${state.discoveryCountry}；城市=${selectedCities}；客户类型=${selectedTypes}。最多返回 ${state.discoveryShowLimit} 条。只返回同时满足筛选条件的相关客户或线索；如无法核验，请说明来源和时间，不要编造。`;
    const sessionKey = ['sta100-overview-customer-discovery', stableKeyPart(state.discoveryCountry), stableKeyPart(selectedCities), stableKeyPart(selectedTypes), state.discoveryShowLimit].join('-');
    const result=await apiFetch('/api/v1/overview/customer-discovery',{method:'POST',body:JSON.stringify({page:'overview',feature:'customer-discovery',message,sessionKey,context:{country:state.discoveryCountry,cities:state.discoveryCities,types:state.discoveryTypes,limit:state.discoveryShowLimit,hasContact:false,targetAgent:'customer-measurement-agent',strictDiscovery:true,lang:state.lang}})});
    replaceRecords(localDiscoveryLeads,result.items);state.assistantResults.customerDiscovery=result;applyTokenUsage(result.tokenUsage);renderPage();
    const accessIssue = hasDiscoveryAccessIssue(result);
    toast(accessIssue?'客户发现未完成':(result.partial?'客户发现返回部分结果':'客户发现完成'),accessIssue?'OpenClaw 客户发现 Agent 尚未获取到可核验公开来源，当前不能生成可靠客户线索。':`${result.usedAgents.length} 个 Agent 参与处理。`,result.partial?'warning':'success');
  } catch(error) { toast('客户发现失败',error.message,'warning'); }
  finally {
    delete state.overviewPending.customerDiscovery;
    if (state.page === 'overview') renderPage();
  }
}

async function backupAgents() {
  try { const result=await apiFetch('/api/v1/agent-backups',{method:'POST',body:'{}'}); state.lastAgentBackup=result; if(isSettingsPage('backup'))renderPage(); toast('智能体备份完成',`${result.path} · ${formatBytes(result.bytes)}`); }
  catch(error) { toast('智能体备份失败',error.message,'warning'); }
}

async function loadOpenClawStatus(force = false) {
  if (state.openClawStatusLoading || (state.openClawStatus && !force)) return state.openClawStatus;
  state.openClawStatusLoading = true;
  if (isSettingsPage('system') || isSettingsPage('model')) renderPage();
  try {
    state.openClawStatus = await apiFetch('/api/v1/openclaw/status');
  } catch (error) {
    state.openClawStatus = { available: false, error: error.message };
  } finally {
    state.openClawStatusLoading = false;
    if (isSettingsPage('system') || isSettingsPage('model')) renderPage();
  }
  return state.openClawStatus;
}

async function loadOpenClawOperationState(force = false) {
	if (state.openClawOperationStateLoading) return state.openClawOperationState;
	const previousKey = `${state.openClawOperationState?.gateway?.state || ''}|${state.openClawOperationState?.gateway?.ready ? 'ready' : 'not-ready'}|${state.openClawOperationState?.operation?.id || ''}|${state.openClawOperationState?.operation?.phase || ''}`;
	state.openClawOperationStateLoading = true;
	try {
		state.openClawOperationState = await apiFetch('/api/v1/openclaw/operation-state');
	} catch (error) {
		state.openClawOperationState = {
			gateway: { state: 'starting', ready: false },
			error: error.message,
		};
	} finally {
		state.openClawOperationStateLoading = false;
		syncOpenClawGatePrompt();
		const currentKey = `${state.openClawOperationState?.gateway?.state || ''}|${state.openClawOperationState?.gateway?.ready ? 'ready' : 'not-ready'}|${state.openClawOperationState?.operation?.id || ''}|${state.openClawOperationState?.operation?.phase || ''}`;
		if (previousKey !== currentKey && (state.page === 'settings' || isSettingsPage('channels') || isSettingsPage('model') || isSettingsPage('system'))) renderPage();
	}
	const gatewayState = String(state.openClawOperationState?.gateway?.state || '');
	if (state.openClawRestoreLoading || state.openClawOperationState?.operation || Object.keys(state.channelActionLoading || {}).length > 0 || ['starting', 'restarting', 'degraded', 'failed'].includes(gatewayState)) {
		monitorOpenClawOperationState();
	} else {
		stopOpenClawOperationMonitor();
	}
	return state.openClawOperationState;
}

function monitorOpenClawOperationState() {
	if (state.openClawOperationMonitor) return;
	state.openClawOperationMonitor = window.setInterval(() => {
		void loadOpenClawOperationState(true);
	}, 3500);
}

function stopOpenClawOperationMonitor() {
	if (!state.openClawOperationMonitor) return;
	window.clearInterval(state.openClawOperationMonitor);
	state.openClawOperationMonitor = null;
}

function openClawCapabilityBlockReason(capability) {
  const operationState = state.openClawOperationState || {};
  const gatewayState = String(operationState.gateway?.state || '').toLowerCase();
  const operation = operationState.operation;
  const modelSyncing = String(state.openClawModels?.gatewaySyncState || '').toLowerCase() === 'syncing';
  const dependent = new Set(['chat', 'model-write', 'channel-write', 'mail-chat', 'mail-config-write', 'dashboard']);
	if (['starting', 'restarting', 'degraded', 'failed'].includes(gatewayState) && dependent.has(capability)) {
		return {
			title: gatewayState === 'failed' ? text('OpenClaw 启动失败', 'OpenClaw failed to start') : gatewayState === 'degraded' ? text('Gateway 控制连接未恢复', 'Gateway control connection is unavailable') : gatewayState === 'restarting' ? text('OpenClaw 正在重启', 'OpenClaw is restarting') : text('OpenClaw 正在启动', 'OpenClaw is starting'),
			message: gatewayState === 'failed' || gatewayState === 'degraded'
				? text('本地功能仍可使用；请在系统页面恢复 Gateway 后再执行此操作。', 'Local features remain available. Recover the Gateway from System before performing this action.')
        : text('当前操作依赖 Gateway，请等待它恢复后再试。', 'This action depends on the Gateway. Wait for it to recover and try again.'),
    };
  }
  if (modelSyncing && ['chat', 'model-write', 'channel-write', 'mail-chat'].includes(capability)) {
    return {
      title: text('OpenClaw 正在同步模型', 'OpenClaw is applying the model configuration'),
      message: text('模型配置尚未应用完成，当前操作会在同步结束后可用。', 'The model configuration is still being applied. This action will be available after synchronization completes.'),
    };
  }
  if (['gateway-restart', 'restore-initial'].includes(operation?.kind) && dependent.has(capability)) {
    return {
      title: text('OpenClaw 正在重启', 'OpenClaw is restarting'),
      message: text('请等待 Gateway 恢复后再执行此操作。', 'Wait for the Gateway to recover before performing this action.'),
    };
  }
  if (operation && capability === 'model-write' && operation.kind !== 'model-config') {
    return {
      title: text('OpenClaw 正在处理操作', 'OpenClaw operation in progress'),
      message: text('已有 OpenClaw 操作正在处理，请完成后再修改模型。', 'Another OpenClaw operation is in progress. Wait for it to finish before changing models.'),
    };
  }
  if (operation && capability === 'channel-write' && operation.kind !== 'channel-config') {
    return {
      title: text('OpenClaw 正在处理操作', 'OpenClaw operation in progress'),
      message: text('已有 OpenClaw 操作正在处理，请完成后再修改通道。', 'Another OpenClaw operation is in progress. Wait for it to finish before changing channels.'),
    };
  }
  return null;
}

function blockOpenClawCapability(capability) {
  const reason = openClawCapabilityBlockReason(capability);
  if (!reason) return false;
  toast(reason.title, reason.message, 'warning');
  return true;
}

function syncOpenClawGatePrompt() {
  const backdrop = document.getElementById('gatewayBlockBackdrop');
  const banner = document.getElementById('openClawStatusBanner');
  if (!backdrop && !banner) return;
  const gatewayState = String(state.openClawOperationState?.gateway?.state || '').toLowerCase();
  const modelSyncing = String(state.openClawModels?.gatewaySyncState || '').toLowerCase() === 'syncing';
  const manualRestarting = state.openClawRestart?.phase === 'restarting';
	const failed = gatewayState === 'failed';
	const degraded = gatewayState === 'degraded';
	const restarting = !failed && (gatewayState === 'restarting' || manualRestarting);
	const starting = !failed && !degraded && !restarting && gatewayState === 'starting';
	const gatewayBlocked = starting || restarting || degraded || failed;
	const shouldShow = gatewayBlocked || modelSyncing;
	const gateState = failed ? 'failed' : degraded ? 'degraded' : restarting ? 'restarting' : starting ? 'starting' : modelSyncing ? 'model-syncing' : '';
  const previous = state.openClawGatePromptState;
  state.openClawGatePromptState = shouldShow ? gateState : '';
  const syncing = modelSyncing && !gatewayBlocked;
  // Keep the legacy backdrop permanently closed. Runtime failures are
  // reported without trapping the user on a page; individual actions use
  // capability guards before they submit a request.
  if (backdrop) backdrop.hidden = true;
  if (!banner) return;
  banner.hidden = !shouldShow;
  banner.dataset.state = gateState;
  const copy = document.getElementById('openClawStatusCopy');
  const iconSlot = document.getElementById('openClawStatusIcon');
  const action = document.getElementById('openClawStatusAction');
  if (!shouldShow) return;
  if (copy) copy.textContent = syncing
    ? text('OpenClaw 正在应用模型配置；模型写入和依赖新配置的聊天暂时暂停。', 'OpenClaw is applying the model configuration; model writes and chats that depend on it are temporarily paused.')
		: failed
			? text('OpenClaw 启动失败；本地功能仍可使用，模型、通道和聊天操作需要恢复 Gateway。', 'OpenClaw failed to start; local features remain available, while model, channel, and chat actions need the Gateway to recover.')
			: degraded
				? text('OpenClaw 已启动，但 Gateway 控制连接未恢复；本地功能仍可使用，请在系统页面查看状态或重启 Gateway。', 'OpenClaw has started, but its Gateway control connection has not recovered. Local features remain available; check System or restart the Gateway.')
			: restarting
        ? text('OpenClaw 正在重启；本地功能仍可使用，相关 AI 操作会在恢复后自动可用。', 'OpenClaw is restarting; local features remain available and dependent AI actions will return when it recovers.')
        : text('OpenClaw 正在启动；本地功能仍可使用，相关 AI 操作会在恢复后自动可用。', 'OpenClaw is starting; local features remain available and dependent AI actions will return when it recovers.');
	if (iconSlot) iconSlot.innerHTML = icon(failed || degraded ? 'triangle-alert' : syncing ? 'settings-2' : 'loader-circle');
	if (action) {
		action.hidden = !(failed || degraded);
		action.innerHTML = failed || degraded ? `${icon('settings-2')}${text('打开系统页面', 'Open System')}` : '';
  }
  if (previous !== gateState || shouldShow) applyIcons();
}

async function loadOpenClawModels(force = false) {
  if (state.openClawModelsPromise) return state.openClawModelsPromise;
  if (state.openClawModelsLoading || (state.openClawModels && !force)) return state.openClawModels;
  state.openClawModelsLoading = true;
  if (isSettingsPage('model') || state.page === 'apps') renderPage();
  state.openClawModelsPromise = (async () => {
    try {
      state.openClawModels = await apiFetch('/api/v1/settings/model');
      state.modelConfigured = isCurrentDefaultModelUsable();
    } catch (error) {
      state.openClawModels = { configured: false, models: [], providers: [], error: error.message };
      state.modelConfigured = false;
    } finally {
      state.openClawModelsLoading = false;
      state.openClawModelsPromise = null;
      // The Applications page displays the default-model capability of Email
      // Agent. Re-render it when the asynchronous model check completes so a
      // browser refresh cannot leave its initial placeholder on screen.
      if (isSettingsPage('model') || isSettingsPage('channels') || state.page === 'apps') renderPage();
      syncOpenClawTopbarEntry();
      syncOpenClawGatePrompt();
    }
    return state.openClawModels;
  })();
  return state.openClawModelsPromise;
}

function monitorModelGatewaySync(syncState) {
  if (syncState !== 'syncing') return;
  const token = ++state.modelSyncMonitorToken;
  const startedAt = Date.now();
  syncOpenClawGatePrompt();
  void (async () => {
    let delay = 2000;
    while (token === state.modelSyncMonitorToken && Date.now() - startedAt < 3 * 60 * 1000) {
      await new Promise(resolve => window.setTimeout(resolve, delay));
      if (token !== state.modelSyncMonitorToken) return;
      const models = await loadOpenClawModels(true);
      await loadOpenClawOperationState(true).catch(() => null);
      const current = models?.gatewaySyncState || '';
      if (current === 'ready') {
        toast(text('OpenClaw 模型同步完成', 'OpenClaw model sync complete'), text('Gateway 已应用最新模型配置。', 'The Gateway has applied the latest model configuration.'), 'success');
        return;
      }
      if (current === 'failed') {
        toast(text('OpenClaw 模型同步失败', 'OpenClaw model sync failed'), models?.gatewaySyncError || text('Gateway 未能应用最新模型配置。', 'The Gateway could not apply the latest model configuration.'), 'warning');
        return;
      }
      delay = Math.min(Math.round(delay * 1.5), 10000);
    }
  })();
}

async function loadOpenClawProviders(force = false) {
  if (state.openClawProvidersPromise) return state.openClawProvidersPromise;
  if (state.openClawProvidersLoading && !force) return state.openClawProviders;
  state.openClawProvidersLoading = true;
  state.openClawProvidersPromise = (async () => {
    try {
      const data = await apiFetch('/api/v1/openclaw/providers');
      state.openClawProviders = data;
      state.openClawProvidersError = '';
    } catch (error) {
      state.openClawProviders = null;
      state.openClawProvidersError = error.message || '';
    } finally {
      state.openClawProvidersLoading = false;
      state.openClawProvidersPromise = null;
    }
    return state.openClawProviders;
  })();
  return state.openClawProvidersPromise;
}

async function loadOpenClawChannels(force = false) {
  if (state.openClawChannelsLoading || (state.openClawChannels && !force)) return state.openClawChannels;
  state.openClawChannelsLoading = true;
  state.openClawChannelsError = '';
  if (isSettingsPage('channels')) renderPage();
  try {
    const data = await apiFetch('/api/v1/openclaw/channels');
    state.openClawChannels = data.channels || [];
    // The catalog is configuration-only. Read the live WeCom status so a
    // server-side duplicate-connection rejection is visible to the operator.
    if (state.openClawChannels.some(item => item.id === 'wecom' && item.configured)) {
      try { await refreshChannelStatus('wecom'); } catch (_) {}
    }
  } catch (error) {
    state.openClawChannels = [];
    state.openClawChannelsError = error.message || '未知错误';
    if (isSettingsPage('channels') && !state.refreshActions.has('refresh-openclaw-channels')) toast(text('OpenClaw 通道读取失败', 'OpenClaw channels failed to load'), error.message, 'warning');
  } finally {
    state.openClawChannelsLoading = false;
    if (isSettingsPage('channels')) renderPage();
  }
  return state.openClawChannels;
}

async function refreshChannelStatus(channel) {
  const data = await apiFetch(`/api/v1/openclaw/channels/${encodeURIComponent(channel)}/status`);
  const normalized = data || {};
  state.openClawChannels = (state.openClawChannels || []).map(item => item.id === channel ? (() => {
    const liveAccounts = Array.isArray(normalized.accounts) ? normalized.accounts.map(account => {
      if (typeof account === 'string') return account;
      return account?.accountId || account?.id || account?.account || account?.name || account?.username || '';
    }).filter(Boolean) : [];
    // Gateway status often exposes only the active/default account. Keep the
    // configured account IDs from the catalog and merge live status into it.
    const accounts = [...new Set([...(Array.isArray(item.accounts) ? item.accounts : []), ...liveAccounts])];
    return {
      ...item,
      configured: normalized.configured ?? item.configured,
      enabled: normalized.enabled ?? item.enabled,
      running: normalized.running ?? item.running,
      connected: normalized.connected ?? item.connected,
      accountCount: accounts.length || item.accountCount,
      accounts,
      lastError: normalized.lastError || item.lastError,
      status: normalized.label || item.status,
    };
  })() : item);
  if (isSettingsPage('channels')) renderPage();
  return normalized;
}

async function loadChannelSkillData(force = false) {
  if (state.channelSkillLoading) return;
  state.channelSkillError = '';
  state.channelSkillDefinitions = [];
  state.channelSkillRoutes = [];
  state.channelSkillSessions = [];
}

async function loadOpenClawSkills(force = false) {
  if (state.openClawSkillsLoading || (state.openClawSkills && !force)) return state.openClawSkills;
  state.openClawSkillsLoading = true;
  state.openClawSkillsError = '';
  if (isSettingsPage('skills') || isSettingsPage('memory')) renderPage();
  try {
    state.openClawSkills = await apiFetch('/api/v1/openclaw/skills');
  } catch (e) {
    state.openClawSkills = null;
    state.openClawSkillsError = e.message || 'Skill 列表读取失败';
    if (isSettingsPage('skills') && !state.refreshActions.has('refresh-openclaw-skills')) toast(text('Skill 列表读取失败', 'Failed to load skills'), e.message, 'warning');
  } finally {
    state.openClawSkillsLoading = false;
    if (isSettingsPage('skills') || isSettingsPage('memory')) renderPage();
  }
  return state.openClawSkills;
}
async function installOpenClawSkill() {
  const spec = prompt(text('请输入 Skill 包名或安装地址', 'Enter a skill package name or install URL')); if (!spec) return;
  try { await apiFetch('/api/v1/openclaw/skills/install', {method:'POST', body:JSON.stringify({spec})}); toast(text('Skill 安装完成', 'Skill installed'), spec, 'success'); await loadOpenClawSkills(true); }
  catch (e) { toast(text('Skill 安装失败', 'Skill install failed'), e.message, 'warning'); }
}
async function loadOpenClawMemory(force = false) {
  if (state.openClawMemoryLoading || (state.openClawMemory && !force)) return state.openClawMemory;
  state.openClawMemoryLoading = true;
  state.openClawMemoryError = '';
  if (isSettingsPage('memory')) renderPage();
  try {
    state.openClawMemory = await apiFetch('/api/v1/openclaw/memory');
  } catch (e) {
    state.openClawMemory = null;
    state.openClawMemoryError = e.message || '记忆状态读取失败';
    if (isSettingsPage('memory')) toast(text('记忆状态读取失败', 'Failed to load memory status'), e.message, 'warning');
  } finally {
    state.openClawMemoryLoading = false;
    if (isSettingsPage('memory')) renderPage();
  }
  return state.openClawMemory;
}
async function installMemoryPlugin() {
  const spec = prompt(text('请输入记忆插件包名或安装地址', 'Enter a memory plugin package or install URL'), 'memory-core'); if (!spec) return;
  try {
    await apiFetch('/api/v1/openclaw/memory/install', {method:'POST', body:JSON.stringify({spec})});
    toast(text('记忆插件安装完成', 'Memory plugin installed'), text('默认记忆已自动关闭。', 'Built-in memory has been disabled.'), 'success');
    await Promise.all([loadOpenClawSkills(true), loadOpenClawMemory(true)]);
  }
  catch (e) { toast(text('记忆插件安装失败', 'Memory plugin install failed'), e.message, 'warning'); }
}

async function loadEmailSettings(force = false) {
  if (state.emailSettingsLoading || (state.emailSettings && !force)) return state.emailSettings;
  state.emailSettingsLoading = true;
  state.emailSettingsError = '';
  if (isSettingsPage('email')) renderPage();
  try {
    state.emailSettings = await apiFetch('/api/v1/email');
  } catch (error) {
    state.emailSettings = null;
    state.emailSettingsError = error.message || text('邮件设置读取失败', 'Failed to load email settings');
  } finally {
    state.emailSettingsLoading = false;
    if (isSettingsPage('email')) renderPage();
  }
  void loadEmailDiagnostics(force);
  return state.emailSettings;
}

async function loadEmailDiagnostics(force = false) {
  if (state.emailDiagnosticsLoading || (state.emailDiagnostics && !force)) return state.emailDiagnostics;
  state.emailDiagnosticsLoading = true;
  try {
    state.emailDiagnostics = await apiFetch('/api/v1/email/diagnostics');
  } catch (error) {
    state.emailDiagnostics = { warning: error.message || text('诊断信息读取失败', 'Failed to load diagnostics') };
  } finally {
    state.emailDiagnosticsLoading = false;
    if (isSettingsPage('email') || state.page === 'apps') renderPage();
    maybeOpenMailboxDeepLink();
  }
  return state.emailDiagnostics;
}

async function loadOpenClawJobs(force = false) {
  if (state.openClawJobsLoading || (state.openClawJobs && !force)) return state.openClawJobs;
  state.openClawJobsLoading = true;
  state.openClawJobsError = '';
  if (isSettingsPage('scheduler')) renderPage();
  try {
    const data = await apiFetch('/api/v1/jobs/runtime');
    state.openClawJobs = data.jobs || [];
    state.openClawCronStatus = data.openclawStatus || null;
    if (data.automation) state.overviewAutomation = data.automation;
    state.openClawJobsError = data.synced === false ? (data.syncError || 'OpenClaw Cron 未完成同步，任务列表为本地状态。') : '';
    replaceRecords(scheduledJobs, state.openClawJobs);
  } catch (error) {
    state.openClawJobs = [];
    state.openClawJobsError = error.message || '未知错误';
    if (isSettingsPage('scheduler') && !state.refreshActions.has('refresh-openclaw-jobs')) toast('定时任务读取失败', error.message, 'warning');
  } finally {
    state.openClawJobsLoading = false;
    if (state.page === 'overview' || isSettingsPage('scheduler')) renderPage();
  }
  return state.openClawJobs;
}

async function loadOpenClawAgents(force = false) {
  if (state.openClawAgentsLoading || (state.openClawAgents && !force)) return state.openClawAgents;
  state.openClawAgentsLoading = true;
  if (state.page === 'agents' || isSettingsPage('system')) renderPage();
  try {
    const data = await apiFetch('/api/v1/openclaw/agents');
    state.openClawAgents = data.agents || [];
  } catch (error) {
    state.openClawAgents = [];
    toast('OpenClaw Agent 读取失败', error.message, 'warning');
  } finally {
    state.openClawAgentsLoading = false;
    if (state.page === 'agents' || isSettingsPage('system')) renderPage();
  }
  return state.openClawAgents;
}

async function loadSystemHealth(force = false) {
  if (state.systemHealthLoading || (state.systemHealth && !force)) return state.systemHealth;
  state.systemHealthLoading = true;
  if (isSettingsPage('system') || isSettingsPage('upgrade')) renderPage();
  try {
    state.systemHealth = await apiFetch('/api/v1/system/health');
  } catch (error) {
    state.systemHealth = { status: 'error', error: error.message };
  } finally {
    state.systemHealthLoading = false;
    if (isSettingsPage('system') || isSettingsPage('upgrade')) renderPage();
  }
  return state.systemHealth;
}

async function loadMemoryPluginStatus(force = false) {
  if (state.memoryPluginLoading || (state.memoryPluginStatus && !force)) return state.memoryPluginStatus;
  state.memoryPluginLoading = true;
  try {
    state.memoryPluginStatus = await apiFetch('/api/v1/openclaw/memory-core');
  } catch (error) {
    state.memoryPluginStatus = { installed: false, enabled: false, error: error.message };
  } finally {
    state.memoryPluginLoading = false;
    if (state.page === 'settings') renderPage();
  }
  return state.memoryPluginStatus;
}

function loadPageOpenClawData() {
  if (state.page === 'agents') void loadOpenClawAgents();
  if (state.page === 'agents') void loadOpenClawModels();
  if (['model', 'channels', 'agents', 'email'].includes(state.page)) void loadOpenClawOperationState();
  if (state.page === 'overview') void loadOpenClawJobs();
  if (state.page === 'overview') void loadTasks();
  const settingsPages = ['settings','model','channels','email','backup','system','upgrade','apps'];
  if (!settingsPages.includes(state.page)) return;
  const activeTab = state.page === 'settings' ? state.settingsTab : state.page;
  if (activeTab === 'model') void loadOpenClawModels();
  if (activeTab === 'model') void loadOpenClawProviders();
  if (['model', 'channels', 'email'].includes(activeTab)) void loadOpenClawOperationState();
  if (activeTab === 'channels') {
    void loadOpenClawModels();
    void loadOpenClawChannels();
	void loadOpenClawOperationState();
  }
  if (activeTab === 'scheduler') {
    void loadOpenClawAgents();
    void loadOpenClawJobs();
  }
  if (activeTab === 'system') {
    void loadOpenClawStatus();
	void loadOpenClawOperationState();
    void loadSystemHealth();
  }
  if (state.page === 'settings') {
    void loadOpenClawStatus();
    void loadOpenClawOperationState();
    void loadMemoryPluginStatus();
  }
  if (activeTab === 'upgrade') void loadSystemHealth();
  if (activeTab === 'email') void loadEmailSettings();
  if (state.page === 'apps') {
    void loadOpenClawModels();
    void loadMailApp();
    void loadEmailDiagnostics();
  }
}

function setPage(page) {
  if (!pageMeta[page] || ['skills', 'memory'].includes(page)) return;
  state.page = page;
  syncPageHeading();
  document.querySelectorAll('.nav-item').forEach(item => item.classList.toggle('active', item.dataset.page === page));
  document.getElementById('sidebar').classList.remove('open');
  renderPage();
  syncOpenClawGatePrompt();
  loadPageOpenClawData();
  history.replaceState(null, '', `#${page}`);
  document.getElementById('pageRoot').focus({ preventScroll: true });
}

function renderPage() {
  if (['model','channels','email','backup','system','upgrade'].includes(state.page)) state.settingsTab = state.page;
  const renderers = { overview: renderOverview, agents: renderAgents, customers: renderCustomers, leads: renderLeads, quotes: renderQuotes, orders: renderOrders, documents: renderDocuments, products: renderProducts, suppliers: renderSuppliers, database: renderDatabase, news: renderNews, settings: renderSettings,
    model: () => renderSettingsContent('model'), channels: () => renderSettingsContent('channels'), apps: renderAppsPage, email: () => renderSettingsContent('email'), backup: () => renderSettingsContent('backup'), system: () => renderSettingsContent('system'), upgrade: () => renderSettingsContent('upgrade') };
  document.getElementById('pageRoot').innerHTML = renderers[state.page]();
  normalizeModuleHeading();
  applyIcons();
  applyEnglishUI(document.getElementById('pageRoot'));
  syncSetupProgress();
  syncOpenClawTopbarEntry();
  syncOpenClawGatePrompt();
  wirePageSpecific();
}

function normalizeModuleHeading() {
  const modules = {
    model: { zh: '模型设置', en: 'LLM Settings' },
    channels: { zh: '通道绑定', en: 'Channel Binding' },
    apps: { zh: '应用', en: 'Application' },
    settings: { zh: '设置', en: 'Settings' },
    system: { zh: '系统信息', en: 'System Info' },
    upgrade: { zh: '升级', en: 'Upgrade' },
    email: { zh: '邮箱智能体', en: 'Email Agent' },
    backup: { zh: '智能体数据备份', en: 'Agent Backup' },
  };
  const module = modules[state.page];
  if (!module) return;
  const heading = document.querySelector('#pageRoot > .panel > .panel-head h2, #pageRoot > .panel > .panel-head h3');
  if (!heading) return;
  heading.classList.add('module-title');
  heading.replaceChildren(document.createTextNode(text(module.zh, module.en)));
}

function automationByKey(key) {
  return (state.overviewAutomation?.items || []).find(item => item.key === key) || {};
}

function channelActionKey(channel, action) {
  return `${String(channel || '').toLowerCase()}::${String(action || '').toLowerCase()}`;
}

function isChannelActionLoading(channel, action) {
  return Boolean(state.channelActionLoading[channelActionKey(channel, action)]);
}

function channelActionLoadingDetail(channel, action) {
  return state.channelActionLoading[channelActionKey(channel, action)]?.detail || '';
}

function setChannelActionLoading(channel, action, detail = '') {
  const key = channelActionKey(channel, action);
  state.channelActionLoading = { ...state.channelActionLoading, [key]: { channel, action, detail, startedAt: Date.now() } };
	monitorOpenClawOperationState();
	void loadOpenClawOperationState(true);
  renderPage();
}

function clearChannelActionLoading(channel, action) {
  const key = channelActionKey(channel, action);
  if (!state.channelActionLoading[key]) return;
  const next = { ...state.channelActionLoading };
  delete next[key];
  state.channelActionLoading = next;
	void loadOpenClawOperationState(true);
  renderPage();
}

function scheduleActionKey(id, action) {
  return `${String(id || '')}::${String(action || '')}`;
}

function isScheduleActionLoading(id, action = '') {
  const prefix = `${String(id || '')}::`;
  if (!action) return Object.keys(state.scheduleActionLoading).some(key => key.startsWith(prefix));
  return Boolean(state.scheduleActionLoading[scheduleActionKey(id, action)]);
}

function setScheduleActionLoading(id, action) {
  state.scheduleActionLoading = { ...state.scheduleActionLoading, [scheduleActionKey(id, action)]: true };
  renderPage();
}

function clearScheduleActionLoading(id, action) {
  const key = scheduleActionKey(id, action);
  if (!state.scheduleActionLoading[key]) return;
  const next = { ...state.scheduleActionLoading };
  delete next[key];
  state.scheduleActionLoading = next;
  renderPage();
}

function businessStatusMeta(status, enabled = true) {
  if (enabled === false) return { label: '已暂停', className: 'neutral', detail: '自动更新已停用，页面继续展示已缓存数据。' };
  switch (String(status || '').toLowerCase()) {
    case 'updated':
      return { label: '数据已更新', className: 'green', detail: '任务结果已写入本机业务库。' };
    case 'syncing':
      return { label: '正在整理', className: 'blue', detail: 'OpenClaw 已执行，正在整理可展示数据。' };
    case 'needs_review':
      return { label: '待人工复核', className: 'amber', detail: '任务已返回，但结果未自动入库。' };
    case 'failed':
      return { label: '更新失败', className: 'red', detail: '任务执行或业务写入失败。' };
    default:
      return { label: '等待首次执行', className: 'amber', detail: '任务已配置，等待 OpenClaw 首次触发。' };
  }
}

function overviewContentStatusLabel(item={}) {
  if (item.businessStatus === 'needs_review' && String(item.businessMessage || '').includes('数据块')) {
    return { label: '格式待复核', className: 'amber', detail: 'OpenClaw 已返回内容，但缺少自动入库格式，页面继续展示缓存数据。' };
  }
  return businessStatusMeta(item.businessStatus, item.enabled);
}

function businessOpenClawAgents() {
  return (state.openClawAgents || []).filter(agent => !agent.isDefault && agent.visibility !== 'system' && agent.id !== 'mail_reader');
}

function humanDateTime(value, fallback = '暂无记录') {
  if (!value) return fallback;
  return formatLocalizedDateTime(String(value).replace(' ', 'T'));
}

function overviewTime(value) {
  if (!value) return '暂无时间';
  const text = String(value);
  const relative = text.match(/^(\d+)\s*(分钟|小时|天|周|月)前$/);
  if (relative) {
    if (state.lang === 'en') {
      const unit = { '分钟': 'minute', '小时': 'hour', '天': 'day', '周': 'week', '月': 'month' }[relative[2]];
      return `${relative[1]} ${unit}${Number(relative[1]) > 1 ? 's' : ''} ago`;
    }
    return text;
  }
  if (text === '刚刚') return state.lang === 'en' ? 'just now' : text;
  const date = new Date(text.replace(' ', 'T'));
  if (!Number.isNaN(date.getTime())) return formatLocalizedDateTime(text);
  if (state.lang === 'en') {
    const englishRelative = text.match(/^(\d+)\s+(minute|minutes|hour|hours|day|days|week|weeks|month|months)\s+ago$/i);
    if (englishRelative) return text;
  }
  return text;
}

function renderOverviewAutomationStrip() {
  const automation = state.overviewAutomation || {};
  const overall = businessStatusMeta(automation.status, state.subscription);
  const items = ['recommendations','news'].map(automationByKey).filter(item => item.key);
  return `<section class="automation-strip panel">
    <div class="automation-main">
      <span class="badge ${overall.className}">${overall.label}</span>
      <div><strong>自动更新状态</strong><p>${escapeHTML(automation.message || overall.detail)}</p></div>
    </div>
    <div class="automation-grid">
      ${items.map(item => {
        const meta = businessStatusMeta(item.businessStatus, item.enabled);
        const moreAction = item.key === 'recommendations' ? 'open-overview-recommendations' : 'open-overview-news';
        const dataCount = item.key === 'recommendations' ? visibleRecommendations().length : visibleNewsItems().length;
        return `<div class="automation-item">
          <div class="automation-card-head">
            <span class="badge ${meta.className}">${meta.label}</span>
            <button class="link-button" data-action="${moreAction}">更多</button>
          </div>
          <strong>${escapeHTML(item.label)}</strong>
          <small>${escapeHTML(item.businessMessage || meta.detail)}</small>
          <em>更新：${escapeHTML(humanDateTime(item.businessUpdatedAt, '等待首次更新'))} · ${escapeHTML(dataCount)} 条</em>
        </div>`;
      }).join('')}
    </div>
  </section>`;
}

function renderOverviewContentStatus(item, countLabel) {
  const meta = overviewContentStatusLabel(item);
  return `<div class="overview-status-line">
    <span class="badge ${meta.className}">${meta.label}</span>
    <span>${escapeHTML(countLabel)}</span>
    <span>最近业务更新：${escapeHTML(humanDateTime(item.businessUpdatedAt, '等待首次更新'))}</span>
    <span>下次调度：${escapeHTML(humanDateTime(item.nextRun, item.enabled === false ? '已暂停' : '等待 OpenClaw 计算'))}</span>
  </div>`;
}

function renderOverview() {
  const displayRecommendations = visibleRecommendations();
  const displayNews = visibleNewsItems();
  const recommendationOverviewLimit = 3;
  const recs = state.recExpanded ? displayRecommendations : displayRecommendations.slice(0, recommendationOverviewLimit);
  const recommendAuto = automationByKey('recommendations');
  const newsAuto = automationByKey('news');
  const nextRunText = humanDateTime(state.overviewAutomation?.nextRun || recommendAuto.nextRun || newsAuto.nextRun, state.subscription ? '等待 OpenClaw 计算' : '不会自动更新');
  return `<div class="page-stack">
    <section class="hero-strip panel">
      <div>
        <span class="badge green">📊 日报订阅</span>
        <h2>行业信息和业务进展，按你的关注条件持续更新</h2>
        <p>系统每 ${escapeHTML(state.newsFrequency)} 由 OpenClaw Agent 执行推荐和新闻更新；结果通过结构化校验后才写入本机业务库。</p>
      </div>
      <div class="subscribe-area">
        <div class="subscribe-meta"><strong>${state.subscription ? '订阅已开启' : '订阅已暂停'}</strong><span>${escapeHTML(state.subscription ? `下次调度 ${nextRunText}` : '不会自动更新')}</span></div>
        <label class="toggle"><input id="subscriptionToggle" type="checkbox" ${state.subscription ? 'checked' : ''}><span></span></label>
      </div>
    </section>

    <section class="metric-grid" aria-label="今日业务摘要">
      ${metrics.map(m => `<button class="metric-button" data-action="metric-detail" data-key="${m.key}"><span class="metric-icon">${icon(m.icon)}</span><span><strong class="metric-number">${m.value}</strong><span class="metric-label">${m.label}</span></span></button>`).join('')}
    </section>

    <section class="content-grid">
      <div class="panel">
        <header class="panel-head"><div><h3>为你推荐</h3><p>根据关注条件、用户操作和智能体记录生成</p></div><div class="inline-actions"><button class="link-button" data-action="recommend-settings">推荐设置</button></div></header>
        ${renderOverviewContentStatus(recommendAuto, `当前可查看 ${displayRecommendations.length} 条推荐`)}
        <div class="recommend-sync-row">${refreshButton('refresh-recommendations',state.recommendRefreshLoading?text('同步中','Syncing'):text('同步刷新','Refresh recommendations'),{busy:state.recommendRefreshLoading,disabled:state.recommendRefreshLoading})}<span>${escapeHTML(recommendAuto.businessMessage || '按推荐设置调用 OpenClaw 推荐 Agent 获取真实内容。')}</span></div>
        <div class="recommendation-list ${state.recExpanded ? 'recommendation-list-expanded' : ''}">
          ${recs.map((r, i) => `<article class="recommendation-item"><span class="recommendation-rank">${String(i + 1).padStart(2, '0')}</span><div class="recommendation-copy"><button class="recommendation-title" data-action="recommend-detail" data-id="${escapeAttr(r.id)}">${escapeHTML(recommendationDisplayTitle(r))}</button><p class="recommendation-preview">${escapeHTML(recommendationPreview(r))}</p><div class="source-line"><span class="mini-source">来源 <strong>${escapeHTML(r.source || '未返回')}</strong></span><span class="mini-source">类型 <strong>${escapeHTML(r.type || '推荐')}</strong></span><span class="mini-source">${escapeHTML(overviewTime(r.updatedAt || r.time))}</span></div></div><button class="table-icon" data-action="recommend-detail" data-id="${escapeAttr(r.id)}" aria-label="查看详情" title="查看详情">${icon('arrow-up-right')}</button></article>`).join('') || `<div class="empty-state compact-empty"><p>暂无有效推荐。当前任务只返回了说明性内容或没有可靠结果，保留的历史缓存仍可在任务记录中复核。</p></div>`}
        </div>
        ${displayRecommendations.length > recommendationOverviewLimit ? `<div class="panel-body recommendation-more-row"><button class="button ghost small" data-action="toggle-recommendations">${icon(state.recExpanded ? 'chevron-up' : 'chevron-down')}${state.recExpanded ? '收起' : '更多'}</button>${state.recExpanded ? `<span class="secondary-text">可在列表内滑动查看 ${displayRecommendations.length} 条推荐</span>` : ''}</div>` : ''}
      </div>
      <aside class="panel">
        <header class="panel-head"><div><h3>行业新闻</h3><p>默认展示相关度最高的 3 条</p></div><div class="inline-actions"><button class="link-button" data-action="news-sources">新闻设置</button></div></header>
        ${renderOverviewContentStatus(newsAuto, `当前可查看 ${displayNews.length} 条资讯`)}
        <div class="news-mini">${displayNews.slice(0,3).map(n => `<button class="news-mini-item" data-action="news-detail" data-title="${escapeAttr(n.title)}"><span class="news-mini-meta"><span class="badge neutral">${escapeHTML(n.category || '行业资讯')}</span><span class="news-time">${escapeHTML(overviewTime(n.updatedAt || n.time))}</span></span><span><h4>${escapeHTML(cleanVisibleText(n.title))}</h4><p>${escapeHTML(newsPreview(n, 120))}</p></span></button>`).join('') || `<div class="empty-state compact-empty"><p>暂无有效行业新闻。请先执行新闻设置中的同步任务。</p></div>`}</div>
        <div class="news-more-row"><button class="button ghost small" data-page="news">${icon('chevron-down')}更多</button></div>
      </aside>
    </section>

    <div class="section-head tool-section-head"><div><h3>🛠️ 智能业务工具</h3><p>不同工具按自身流程调用 OpenClaw Agent，输出统一展示。</p></div><span class="meta">统一结果 · 冲突信息并列保留</span></div>
    <section class="tool-grid">
      <article class="panel tool-panel tool-panel-wide">
        <header class="tool-header"><div><h3>🏭 OEM 工厂智能匹配</h3><p>用户输入需求后，系统整理已索引证据并调用 OEM 工厂匹配助手返回结果。</p></div></header>
        <div class="panel-body">
          <div class="filter-row tool-presets">${['公路整车 OEM 1000 台','E-bike 电池 OEM 100 组','中置电机 500 套','头盔 MIPS 500 个'].map(v=>`<button class="filter-chip" data-action="oem-preset" data-value="${v}">${v}</button>`).join('')}</div>
          <div class="filter-row oem-category-tags" aria-label="知识库分类">${[{value:'全部',label:'全部已索引分类'},...state.oemCategories].map(category=>`<button class="filter-chip ${state.oemCategory===category.value||(category.value==='全部'&&state.oemCategory==='全部骑行类目')?'active':''}" data-action="oem-category" data-value="${escapeAttr(category.value)}">${escapeHTML(category.label)}${category.documents?` (${category.documents})`:''}</button>`).join('') || '<span class="secondary-text">知识库同步完成后将展示可选分类</span>'}</div>
          <div class="tool-form">
            <label class="field-search tool-query">${icon('search')}<input id="oemQuery" value="${escapeAttr(state.oemQuery)}" placeholder="输入产品、数量、市场和要求"></label>
            <button class="button primary" data-action="oem-run" aria-busy="${state.overviewPending.oem?'true':'false'}">${icon(state.overviewPending.oem?'loader-circle':'scan-search')}${state.overviewPending.oem?'匹配中':'开始匹配'}</button>
          </div>
          <div class="agent-chain-note"><span class="agent-icon">${icon('workflow')}</span><span><strong>本地证据 → OEM 工厂匹配助手 → 统一汇总</strong><small>分类仅展示已索引的 OEM 产品品类；可按标签筛选，输入需求支持模糊匹配；冲突信息全部保留。</small></span></div>
          <div class="tool-results" id="oemResults">${renderOEMCards()}</div>
        </div>
      </article>

      <article class="panel tool-panel">
        <header class="tool-header"><div><h3>🔍 客户统一搜索</h3><p>优先检索本地客户、线索和已索引知识库；可按需补充互联网公开来源。</p></div></header>
        <div class="panel-body">
          <div class="tool-form compact">
            <label class="field-search tool-query">${icon('search')}<input id="unifiedCustomerQuery" value="${escapeAttr(state.customerSearchQuery)}" placeholder="国家、公司、业务、邮箱或电话"></label>
            <label class="contact-check"><input class="checkbox" id="hasContactOnly" type="checkbox" ${state.customerHasContact?'checked':''}> 必有联系方式</label>
            <label class="contact-check"><input class="checkbox" id="customerSearchInternet" type="checkbox" ${state.customerSearchInternet?'checked':''}> 补充互联网</label>
            <button class="button primary" data-action="unified-customer-search" aria-busy="${state.overviewPending.customerSearch?'true':'false'}">${icon(state.overviewPending.customerSearch?'loader-circle':'search')}${state.overviewPending.customerSearch?'搜索中':'搜索'}</button>
          </div>
          <div class="agent-chain-note"><span class="agent-icon">${icon('workflow')}</span><span><strong>用户输入 → 本地客户 / 线索 / 知识库 → 按需补充互联网</strong><small>“代理商、经销商、分销商”会匹配 Dealer、Distributor 等渠道类型；所有来源分别保留。</small></span></div>
          <div class="tool-results customer-result-list unified-customer-result-list" id="unifiedCustomerResults">${renderUnifiedCustomerCards()}</div>
        </div>
      </article>

      <article class="panel tool-panel">
          <header class="tool-header"><div><h3>🌍 本地客户发现</h3><p>选择国家（单选）、城市和客户类型（可多选），OpenClaw 客户发现 Agent 将搜索符合条件的公开来源客户线索。</p></div></header>
          <div class="panel-body">
          <div class="tool-form compact discovery-form">
            <label class="discovery-field"><span>国家</span><select class="select" id="discoveryCountry">${Object.keys(discoveryCities).sort((a,b)=>a.localeCompare(b,'zh-CN')).map(v=>`<option value="${escapeAttr(v)}" ${state.discoveryCountry===v?'selected':''}>${escapeHTML(localizedCountry(v))}</option>`).join('')}</select></label>
            <label class="field-number discovery-limit"><span>返回条数</span><input class="input" id="discoveryShowLimit" type="number" min="1" max="100" step="1" value="${state.discoveryShowLimit}"></label>
            <div class="discovery-picker discovery-picker-cities"><div class="discovery-picker-head"><strong>城市</strong><span>${(state.discoveryCities||[]).length} 个已选</span></div><div class="discovery-chip-grid" id="discoveryCitiesRow">${(discoveryCities[state.discoveryCountry]||[]).map(v=>`<button type="button" class="filter-chip ${(state.discoveryCities||[]).includes(v)?'active':''}" data-discovery-city="${escapeAttr(v)}">${escapeHTML(v)}</button>`).join('')}</div></div>
            <div class="discovery-picker"><div class="discovery-picker-head"><strong>客户类型</strong><span>${(state.discoveryTypes||[]).length} 个已选</span></div><div class="discovery-chip-grid discovery-type-grid" id="discoveryTypesRow">${[['Distributor','经销商'],['Importer','进口商'],['Dealer','车店'],['Brand','品牌'],['OEM','OEM']].map(([v,l])=>`<button type="button" class="filter-chip ${(state.discoveryTypes||[]).includes(v)?'active':''}" data-discovery-type="${v}">${l}</button>`).join('')}</div></div>
            <div class="discovery-actions"><div class="agent-chain-note discovery-agent-note"><span class="agent-icon">${icon('bot')}</span><span><strong>OpenClaw · CustomerMeasurementAgent</strong><small>国家单选，城市和类型多选；无可靠公开来源时不编造结果。</small></span></div><div class="discovery-action-buttons"><button class="button" data-action="save-discovery-settings">${icon('save')}保存默认</button><button class="button primary" data-action="local-discovery-search" aria-busy="${state.overviewPending.customerDiscovery?'true':'false'}">${icon(state.overviewPending.customerDiscovery?'loader-circle':'radar')}${state.overviewPending.customerDiscovery?'发现中':'开始发现'}</button></div></div>
          </div>
          <div class="tool-results customer-result-list" id="localDiscoveryResults">${renderLocalDiscoveryCards()}</div>
        </div>
      </article>
    </section>
  </div>`;
}

async function saveDiscoverySettings() {
  const input = document.getElementById('discoveryShowLimit');
  const text = input?.value.trim() || '';
  const value = Number(text);
  if (!/^\d+$/.test(text) || !Number.isInteger(value) || value < 1 || value > 100) {
    input?.setCustomValidity('返回数量必须是 1-100 的整数。');
    input?.reportValidity();
    input?.focus();
    toast('默认数量无效', '请输入 1-100 的整数。', 'warning');
    return;
  }
  input?.setCustomValidity('');
  state.discoveryShowLimit = value;
  const button = document.querySelector('[data-action="save-discovery-settings"]');
  if (button) { button.disabled = true; button.innerHTML = `${icon('loader-circle')}保存中`; applyIcons(); }
  try {
    await savePreferences();
    renderPage();
    toast('客户发现默认设置已保存', `以后每次默认最多返回 ${value} 条客户线索。`, 'success');
  } catch (error) {
    if (button) { button.disabled = false; button.innerHTML = `${icon('save')}保存默认`; applyIcons(); }
    toast('默认设置保存失败', error.message, 'warning');
  }
}

function renderOEMCards() {
  const result=state.assistantResults.oem;
  if(!result)return `<div class="tool-empty">输入需求后，系统将从已索引的 Agent 知识库整理证据，再调用 OEM 专业 Agent 返回结果。</div>`;
  const rows = Array.isArray(result.items) ? result.items : [];
  const summary = renderAssistantSummary(result,'OEM 匹配分析');
  if (!rows.length) return summary;
  return `${summary}<div class="oem-match-list">${rows.map((item,index)=>`<article class="customer-match-row oem-match-row"><span class="match-score">${escapeHTML(String(item.score || index + 1))}<small>${item.score?'分':'位'}</small></span><span class="customer-match-copy"><strong>${escapeHTML(item.title || item.name || '候选工厂')}</strong><small>${escapeHTML([item.category,item.capacity,item.moq].filter(Boolean).join(' · ') || '能力信息待核实')}</small><em>${icon('factory')} ${escapeHTML(item.reason || item.detail || 'OpenClaw 已返回结构化候选结果')}</em></span><span class="badge blue">${escapeHTML(item.source || '来源待核实')}</span></article>`).join('')}</div>`;
}

function renderAssistantSummary(result,title) {
  const agents=(result.usedAgents||[]).join('、')||'无成功调用';
  const text = cleanVisibleText(result.text || '暂无汇总文本', '暂无汇总文本');
  return `<article class="assistant-summary"><div class="spread"><strong>${escapeHTML(title)}</strong><span class="badge ${result.partial?'amber':'green'}">${result.partial?'部分结果':'已完成'}</span></div><p>${escapeHTML(text).replace(/\n/g,'<br>')}</p><div class="source-line"><span class="mini-source">参与 Agent <strong>${escapeHTML(agents)}</strong></span><span class="mini-source">本地证据 <strong>${result.evidence?.length||0} 条</strong></span><span class="mini-source">结构化结果 <strong>${Array.isArray(result.items)?result.items.length:0} 条</strong></span><span class="mini-source">冲突 <strong>${result.conflicts?.length||0} 组</strong></span></div></article>`;
}

function renderCompactAssistantSummary(result,title,emptyText='暂无明确结果') {
  if (!result) return '';
  const text = compactAssistantText(result.text || emptyText);
  const issue = title.includes('客户发现') && hasDiscoveryAccessIssue(result);
  return `<article class="assistant-summary compact-summary ${issue?'assistant-summary-warning':''}"><div class="spread"><strong>${escapeHTML(title)}</strong><span class="badge ${issue||result.partial?'amber':'green'}">${issue?'未完成':(result.partial?'部分':'完成')}</span></div><p>${escapeHTML(text).replace(/\n/g,'<br>')}</p></article>`;
}

function compactAssistantText(value) {
  const text = cleanVisibleText(value, '暂无明确结果')
    .replace(/请结合证据记录编号和更新时间人工复核。?/g, '')
    .replace(/具体原因可在消息下方阶段结果中查看。?/g, '')
    .replace(/已从本机业务数据库检索到\s*\d+\s*条证据和\s*\d+\s*条可展示记录，?/g, '')
    .replace(/最终协调 Agent 未完成，当前为部分结果。?/g, '')
    .trim();
  if (text.length <= 360) return text;
  return `${text.slice(0, 360)}…`;
}

function renderUnifiedCustomerCards() {
  const rows = unifiedSearchCustomers.filter(r => !state.customerHasContact || Boolean([r.contact,r.phone,r.email,r.website].find(Boolean)));
  const summary=state.assistantResults.customerSearch?renderCompactAssistantSummary(state.assistantResults.customerSearch,'搜索结果'):'';
  return `${summary}${rows.map(r=>{const sourceType=r.sourceType||'internet';const sourceLabel=r.sourceLabel||r.source||'来源待核实';const sourceClass=['local_business','local_lead','local_knowledge'].includes(sourceType)?'green':'blue';const sourceName=sourceType==='local_business'?'本地业务数据':sourceType==='local_lead'?'本地线索库':sourceType==='local_knowledge'?'本地知识库':'互联网公开来源';const sourceURL=safeExternalURL(r.sourceUrl);return `<article class="customer-match-row"><span class="match-score">${escapeHTML(String(r.score||0))}<small>分</small></span><span class="customer-match-copy"><strong>${escapeHTML(r.name||'未命名客户')}</strong><small>${escapeHTML([r.country,r.city,r.type].filter(Boolean).join(' · ')||'区域和类型待核实')} · ${escapeHTML(r.business||'暂无业务描述')}</small><em>${icon('contact-round')} ${escapeHTML([r.contact,r.phone,r.email].filter(Boolean).join(' · ')||'未填写')}</em><span class="source-line"><span class="badge ${sourceClass}">${sourceName}</span><span class="mini-source">${escapeHTML(sourceLabel)}</span>${r.sourceUpdatedAt||r.updatedAt?`<span class="mini-source">更新 ${escapeHTML(overviewTime(r.sourceUpdatedAt||r.updatedAt))}</span>`:''}${sourceURL?`<a class="mini-source" href="${escapeAttr(sourceURL)}" target="_blank" rel="noreferrer">查看原文</a>`:''}</span></span><span class="badge ${sourceClass}" title="${escapeAttr(sourceType==='internet'?'互联网公开来源':'本地来源')}">${sourceType==='internet'?'互联网':'本地'}</span><button class="table-icon" data-action="unified-customer-detail" data-name="${escapeAttr(r.name||'')}" title="查看详情">${icon('arrow-up-right')}</button></article>`;}).join('')}`;
}

function renderLocalDiscoveryCards() {
  const rows=localDiscoveryLeads.slice(0, Math.max(1, Number(state.discoveryShowLimit) || 10));
  const result = state.assistantResults.customerDiscovery;
  const accessIssue = hasDiscoveryAccessIssue(result);
  const failed = hasAssistantFailure(result);
  // 简洁展示：只显示筛选条件和状态，带一键转化按钮
  const addAllBtn = rows.length ? `<button class="button small" data-action="add-all-discovery-leads">${icon('plus')}一键转化全部</button>` : '';
  const filterInfo = `<div class="discovery-filter-info"><div class="discovery-filter-copy"><span class="badge ${accessIssue||failed?'amber':(result?'green':'neutral')}">${accessIssue||failed?'未完成':(result?'已完成':'待查询')}</span><span class="secondary-text">${state.discoveryCountry} · ${(state.discoveryCities||[]).join('、')} · ${(state.discoveryTypes||[]).join('、')}</span><span class="secondary-text">${rows.length} 条结果</span></div>${addAllBtn}</div>`;
  if (accessIssue || failed) return `${filterInfo}<div class="tool-empty tool-empty-warning">${icon('wifi-off')} ${escapeHTML(discoveryFailureText(result, accessIssue))}</div>`;
  if (!result) return `${filterInfo}<div class="tool-empty">选择国家、城市和客户类型后，系统会直接调用 OpenClaw 客户发现 Agent 搜索相关线索。</div>`;
  if (!rows.length) return `${filterInfo}<div class="tool-empty">OpenClaw 客户发现 Agent 已完成检索，但没有返回同时满足当前国家、城市和客户类型条件的可核验客户线索。</div>`;
  const rowsHTML = rows.map(r=>`<article class="customer-match-row discovery-match-row"><span class="match-score">${r.score}<small>分</small></span><span class="customer-match-copy"><strong>${r.name}</strong><small>${r.country} · ${Array.isArray(r.city)?r.city.join('、'):r.city} · ${Array.isArray(r.type)?r.type.join('、'):r.type}</small><em>${icon('contact-round')} ${r.contact||'未填写'}</em></span><span class="match-status-actions"><span class="badge blue">已整合</span><button class="table-icon" data-action="add-to-leads" data-name="${r.name}" title="加入线索库">${icon('plus')}</button></span><button class="table-icon" data-action="local-lead-detail" data-name="${r.name}" title="查看详情">${icon('arrow-up-right')}</button></article>`).join('');
  return `${filterInfo}${rowsHTML}`;
}

function hasAssistantFailure(result) {
  if (!result) return false;
  if (Array.isArray(result.items) && result.items.length) return false;
  return Boolean(result.partial) || (result.pipeline||[]).some(stage => stage.status === 'failed') || (result.agentOutputs||[]).some(output => output.error);
}

function discoveryFailureText(result, accessIssue=false) {
  if (!result) return 'OpenClaw 客户发现 Agent 暂不可用。';
  if (accessIssue) return 'OpenClaw 客户发现 Agent 尚未获取到可核验公开来源。请确认该 Agent 的公开来源能力后，再按国家、城市和客户类型重新发现。';
  const failedStage = (result.pipeline||[]).find(stage => stage.status === 'failed');
  const outputError = (result.agentOutputs||[]).find(output => output.error)?.error;
  return cleanVisibleText(failedStage?.detail || outputError || result.text || 'OpenClaw 客户发现 Agent 调用失败，请先检查模型配置和 OpenClaw 网关状态。', 'OpenClaw 客户发现 Agent 调用失败，请先检查模型配置和 OpenClaw 网关状态。');
}

function hasDiscoveryAccessIssue(result) {
  if (!result) return false;
  const text = [result.text, ...(result.pipeline||[]).map(stage=>`${stage.detail||''} ${stage.reason||''} ${stage.data||''}`), ...(result.agentOutputs||[]).map(output=>`${output.text||''} ${output.error||''}`)].join(' ').toLowerCase();
  return text.includes('公开来源能力不可用') ||
    text.includes('尚未获取到可核验公开来源') ||
    text.includes('联网检索或网页读取工具不可用') ||
    (text.includes('web_search') && (text.includes('disabled') || text.includes('no provider') || text.includes('禁用'))) ||
    (text.includes('web_fetch') && (text.includes('private/internal/special-use') || text.includes('timeout') || text.includes('超时') || text.includes('被拦截'))) ||
    text.includes('未取到任何页面正文');
}

function unifiedCustomerDetail(name) {
  const customer = unifiedSearchCustomers.find(r => r.name === name);
  if (!customer) return;
  const sourceType = String(customer.sourceType || 'internet');
  const sourceURL = safeExternalURL(customer.sourceUrl);
  const sourceName = sourceType === 'local_business' ? '本地业务数据库' : sourceType === 'local_lead' ? '本地线索库' : sourceType === 'local_knowledge' ? '本地知识库' : '互联网公开来源';
  const value = (item, fallback = '未提供') => String(item ?? '').trim() || fallback;
  const fields = [['客户编号', customer.id], ['国家', customer.country], ['城市', customer.city], ['客户类型', customer.type], ['业务方向', customer.business], ['联系人', customer.contact], ['电话', customer.phone], ['邮箱', customer.email], ['官网', customer.website], ['地址', customer.address], ['来源', value(customer.source, sourceName)], ['来源文件', customer.sourcePath], ['更新时间', customer.sourceUpdatedAt || customer.updatedAt], ['数据新鲜度', customer.freshness], ['匹配理由', customer.reason], ['联系方式过滤', state.customerHasContact ? '已启用' : '未启用']];
  const content = value(customer.content || customer.business, '暂无可展示的知识库正文片段');
  openDrawer({ title: value(customer.name, '客户详情'), eyebrow: `客户统一搜索 / ${sourceName}`, body: `<div class="spread"><span class="badge ${sourceType === 'internet' ? 'blue' : 'green'}">${sourceType === 'internet' ? '互联网' : '本地来源'}</span><span class="secondary-text">匹配 ${escapeHTML(String(customer.score ?? '待核实'))} 分</span></div><div class="detail-grid" style="margin-top:15px">${fields.map(([label,item])=>`<div class="detail-field"><label>${label}</label><strong>${escapeHTML(value(item))}</strong></div>`).join('')}</div><div class="divider-title" style="margin:20px 0 12px">详情内容</div><div class="recommendation-detail-summary" style="white-space:pre-wrap;line-height:1.75">${escapeHTML(content)}</div><div class="divider-title" style="margin:20px 0 12px">来源信息</div><p class="secondary-text" style="line-height:1.8">${escapeHTML(value(customer.sourceLabel, sourceName))}；更新时间：${escapeHTML(overviewTime(customer.sourceUpdatedAt || customer.updatedAt, '未提供'))}。</p>${sourceURL ? `<div class="inline-actions" style="margin-top:16px"><a class="button" href="${escapeAttr(sourceURL)}" target="_blank" rel="noreferrer">${icon('external-link')}查看原文</a></div>` : ''}` });
}

function localLeadDetail(name) {
  const lead = localDiscoveryLeads.find(item => item.name === name);
  if (!lead) return;
  const sourceButton = lead.sourceUrl ? `<div class="inline-actions" style="margin-top:16px"><button class="button" onclick="window.open('${escapeAttr(lead.sourceUrl)}','_blank','noopener,noreferrer')">${icon('external-link')}查看原文</button></div>` : '';
  openDrawer({ title: lead.name, eyebrow: '本地客户发现 / OpenClaw', body: `<div class="spread"><span class="badge blue">CustomerMeasurementAgent</span><span class="secondary-text">匹配 ${escapeHTML(String(lead.score ?? '待核实'))} 分</span></div><div class="detail-grid" style="margin-top:15px">${[['国家',lead.country],['城市',Array.isArray(lead.city)?lead.city.join('、'):lead.city],['客户类型',Array.isArray(lead.type)?lead.type.join('、'):lead.type],['业务方向',lead.business||'未提供'],['联系人',lead.contact||'未提供'],['电话',lead.phone||'未提供'],['邮箱',lead.email||'未提供'],['官网',lead.website||'未提供'],['地址',lead.address||'未提供'],['来源',lead.source||'未提供'],['更新时间',lead.updatedAt||'未提供'],['匹配理由',lead.reason||'未提供']].map(([label,value])=>`<div class="detail-field"><label>${label}</label><strong>${escapeHTML(String(value||'未提供'))}</strong></div>`).join('')}</div>${sourceButton}<div class="agent-chain-note" style="margin-top:16px"><span class="agent-icon">${icon('bot')}</span><span><strong>筛选条件 → CustomerMeasurementAgent → 结构化客户线索</strong><small>只展示满足国家、城市和客户类型条件的候选客户；无可靠结果时不编造。</small></span></div><div style="margin-top:16px"><button class="button primary" data-action="add-to-leads" data-name="${lead.name}">${icon('plus')}加入线索库</button></div>` });
}

async function addDiscoveryLeadToLeads(name) {
  const lead = localDiscoveryLeads.find(item => item.name === name);
  if (!lead) return;
  const payload = {
    name: lead.name,
    type: Array.isArray(lead.type) ? lead.type[0] : (lead.type || 'Distributor'),
    country: lead.country || '',
    city: Array.isArray(lead.city) ? lead.city.join('、') : (lead.city || ''),
    contact: lead.contact || '',
    phone: lead.phone || '',
    email: lead.email || '',
    website: lead.website || '',
    address: lead.address || '',
    business: lead.business || '',
    source: lead.source || 'OpenClaw 客户发现',
    sourceUrl: lead.sourceUrl || '',
    score: lead.score || 0,
    reason: lead.reason || '',
  };
  try {
    const response = await apiFetch('/api/v1/leads', { method: 'POST', body: JSON.stringify(payload) });
    leads.push(response);
    toast('已加入线索库', `线索 "${lead.name}" 已保存到线索库。`);
    renderPage();
  } catch (error) {
    toast('加入线索库失败', error.message, 'warning');
  }
}

async function addAllDiscoveryLeadsToLeads() {
  if (!localDiscoveryLeads.length) { toast('无可加入线索', '当前没有客户发现结果。', 'warning'); return; }
  const existingNames = new Set(leads.map(l => l.name));
  const newLeads = localDiscoveryLeads.filter(lead => !existingNames.has(lead.name));
  if (!newLeads.length) { toast('已是线索', '所有发现的客户都已在线索库中。', 'warning'); return; }
  let added = 0;
  for (const lead of newLeads) {
    const payload = {
      name: lead.name,
      type: Array.isArray(lead.type) ? lead.type[0] : (lead.type || 'Distributor'),
      country: lead.country || '',
      city: Array.isArray(lead.city) ? lead.city.join('、') : (lead.city || ''),
      contact: lead.contact || '',
      phone: lead.phone || '',
      email: lead.email || '',
      website: lead.website || '',
      address: lead.address || '',
      business: lead.business || '',
      source: lead.source || 'OpenClaw 客户发现',
      sourceUrl: lead.sourceUrl || '',
      score: lead.score || 0,
      reason: lead.reason || '',
    };
    try {
      const response = await apiFetch('/api/v1/leads', { method: 'POST', body: JSON.stringify(payload) });
      leads.push(response);
      added++;
    } catch (error) { /* skip failed ones */ }
  }
  toast('已加入线索库', `已将 ${added} 条客户发现结果保存到线索库。`);
  renderPage();
}

async function oemExport() {
  try {
    await apiFetch('/api/v1/overview/oem-matches/export',{method:'POST',body:JSON.stringify({query:state.oemQuery,category:state.oemCategory})});
  } catch (error) {
    toast('OEM 报告暂不可生成',error.message,'warning');
  }
}

function offlineUpgradeModal() {
  openModal({
    title: text('导入离线升级包', 'Import offline upgrade package'),
    eyebrow: text('版本升级 / 管理员操作', 'Upgrade / Administrator action'),
    dismissOnBackdrop:false,
    body: `<input id="upgradeFileInput" type="file" accept=".zip" hidden><div class="upload-zone"><div><span class="upload-icon">${icon('package-open')}</span><h3>${text('选择 A100 Private AI Assistant 离线升级包', 'Choose an A100 Private AI Assistant offline upgrade package')}</h3><p>${text('仅支持 .zip；导入后校验版本、架构、签名、完整性和兼容性。校验通过后仍需确认才会安装。', 'Only .zip files are supported. Version, architecture, signature, integrity and compatibility are verified before a separate installation confirmation.')}</p><button class="button primary" data-action="choose-upgrade-package">${icon('file-up')}${text('选择 .zip 升级包', 'Choose .zip package')}</button></div></div><div class="model-warning" style="margin-top:14px"><span>${icon('shield-check')} ${text('普通升级仅替换包中声明的 A100 Web 或受管智能体插件，不覆盖用户配置和数据。恢复出厂包会明确显示清空范围，需再次确认。', 'A normal upgrade replaces only the declared A100 Web program or managed Agent plugins and preserves user data. A factory-reset package explicitly shows its data-clearing scope and requires another confirmation.')}</span></div>`,
    footer: `<button class="button" data-action="close-modal">${text('取消', 'Cancel')}</button>`
  });
  document.getElementById('upgradeFileInput').addEventListener('change', e => verifyUpgradePackage(e.target.files[0]));
  void showPendingOfflineUpgrade();
}

function upgradeImportStatusHTML(code, message, loading=false, warning=false) {
  const statusCode=String(code||'').trim();
  return `<div class="model-warning${warning?' error':''}" style="margin-top:14px" role="status" aria-live="polite"><span>${icon(loading?'loader-circle':warning?'triangle-alert':'check-circle-2')} <strong>${text('状态码','Status code')}：${escapeHTML(statusCode)}</strong><br>${escapeHTML(message||'')}</span></div>`;
}

async function showPendingOfflineUpgrade() {
  try {
    const status=await apiFetch('/api/v1/system/upgrade/status');
    const pending=status.pendingImport;
    if(!pending?.uploadId || state.selectedUpgradeFile || !document.getElementById('upgradeFileInput'))return;
    state.pendingUpgrade={uploadId:pending.uploadId,factoryReset:pending.action==='factory-reset'};
    const body=document.getElementById('modalBody');
    const footer=document.getElementById('modalFooter');
    if(!body||!footer)return;
    const isFactoryReset=pending.action==='factory-reset';
    body.innerHTML=`${upgradeImportStatusHTML('UPGRADE_VERIFIED',text('已有升级包已完成后端校验，等待确认安装。','An upgrade package has passed backend validation and is waiting for installation confirmation.'))}${isFactoryReset?factoryResetConfirmationHTML():`<div class="empty-state"><div>${icon('package-check')}</div><div><h3>${text('已有待安装升级包', 'An upgrade package is waiting')}</h3><p>${text('该包已通过校验。可确认安装，或取消导入以释放本地空间后选择其它升级包。', 'This package has been verified. Confirm installation, or cancel the import to free local space before choosing another package.')}</p></div></div>`}`;
    footer.innerHTML=`<button class="button" data-action="cancel-imported-upgrade">${text('取消导入', 'Cancel import')}</button><button id="confirmOfflineUpgradeButton" class="button primary" data-action="confirm-offline-upgrade"${isFactoryReset?' disabled':''}>${icon('shield-check')}${text(isFactoryReset?'确认恢复出厂':'确认安装', isFactoryReset?'Confirm factory reset':'Confirm install')}</button>`;
    if(isFactoryReset)bindFactoryResetConfirmation();
    applyIcons();
  } catch (_) {
    // The normal import form remains usable when the optional status read is unavailable.
  }
}

function verifyUpgradePackage(file) {
  if (!file || state.upgradeImportPending) return;
  const body = document.getElementById('modalBody');
  const footer = document.getElementById('modalFooter');
  const valid = file.name.toLowerCase().endsWith('.zip');
  state.selectedUpgradeFile=valid?file:null;
  body.innerHTML = `<div class="upgrade-file"><span class="upload-icon">${icon(valid ? 'file-check-2' : 'file-warning')}</span><div><strong>${escapeHTML(file.name)}</strong><small>${formatBytes(file.size)} · ${text('本机文件', 'Local file')}</small></div></div><div class="upgrade-checks"><div>${icon(valid?'check-circle-2':'circle-x')}<span>${text('文件扩展名', 'File extension')}</span><strong>${valid?text('通过本地检查','Local check passed'):text('失败','Failed')}</strong></div><div>${icon('cpu')}<span>${text('目标架构', 'Target architecture')}</span><strong>${text('等待后端解析','Waiting for backend')}</strong></div><div>${icon('shield-check')}<span>${text('签名与完整性', 'Signature and integrity')}</span><strong>${text('等待后端校验','Waiting for backend')}</strong></div><div>${icon('hard-drive')}<span>${text('磁盘空间', 'Disk space')}</span><strong>${text('安装前校验','Checked before install')}</strong></div></div>`;
  footer.innerHTML = `<button class="button" data-action="close-modal">${text('取消', 'Cancel')}</button>${valid ? `<button id="importUpgradePackageButton" class="button primary" data-action="import-upgrade-package">${icon('shield-check')}${text('提交后端校验', 'Submit for backend validation')}</button>` : ''}`;
  applyIcons();
}

async function importOfflineUpgrade() {
  if(!state.selectedUpgradeFile||state.upgradeImportPending)return;
  state.upgradeImportPending=true;
  state.modalDismissOnBackdrop=false;
  const selectedFile=state.selectedUpgradeFile;
  const form=new FormData();form.append('file',state.selectedUpgradeFile);
  const bodyBefore=document.getElementById('modalBody');
  const footerBefore=document.getElementById('modalFooter');
  if(bodyBefore)bodyBefore.innerHTML=`<div class="upgrade-file"><span class="upload-icon">${icon('file-up')}</span><div><strong>${escapeHTML(selectedFile.name)}</strong><small>${formatBytes(selectedFile.size)} · ${text('正在上传并校验','Uploading and validating')}</small></div></div>${upgradeImportStatusHTML('UPGRADE_VERIFYING',text('后端正在校验包版本、架构、签名、完整性和兼容性，请勿重复提交。','The backend is validating package version, architecture, signature, integrity, and compatibility. Do not submit again.'),true)}`;
  if(footerBefore)footerBefore.innerHTML=`<button class="button" disabled>${text('校验中','Validating')}</button><button id="importUpgradePackageButton" class="button primary" disabled>${icon('loader-circle')}${text('后端校验中','Backend validation in progress')}</button>`;
  applyIcons();
  try {
    const result=await apiFetch('/api/v1/system/upgrade/import',{method:'POST',body:form});
    state.pendingUpgrade=result;
    const manifest=result.verification?.manifest||{};
    const factoryReset=manifest.openclawPolicy?.action==='factory-reset';
    state.pendingUpgrade={...result,factoryReset};
    const managedPlugins=Array.isArray(manifest.managedAgentPlugins)?manifest.managedAgentPlugins:[];
    const managedPluginNames=managedPlugins.map(plugin=>String(plugin?.id||'').trim()).filter(Boolean);
    const upgradesPlugins=managedPluginNames.length>0;
    const scope=factoryReset
      ? text('A100 与 OpenClaw', 'A100 and OpenClaw')
      : upgradesPlugins
      ? text(`A100 Web、智能体插件（${managedPluginNames.join(', ')}）`, `A100 Web and Agent plugin(s) (${managedPluginNames.join(', ')})`)
      : text('A100 Web', 'A100 Web');
    const impact=upgradesPlugins
      ? text('用户配置、邮箱账户、通道和聊天记录会保留。', 'User configuration, mail accounts, channels, and chat history will be preserved.')
      : text('用户配置和数据会保留。', 'User configuration and data will be preserved.');
    const body=document.getElementById('modalBody');
    const footer=document.getElementById('modalFooter');
    if(!body||!footer){state.upgradeImportPending=false;state.modalDismissOnBackdrop=false;return;}
    body.innerHTML=`<div class="upgrade-checks"><div>${icon('package-check')}<span>${text('包版本', 'Package version')}</span><strong>${escapeHTML(manifest.appVersion||'')}</strong></div><div>${icon('shield-check')}<span>${text('签名校验', 'Signature')}</span><strong>${text('校验通过', 'Verified')}</strong></div><div>${icon('boxes')}<span>${text('升级内容', 'Upgrade contents')}</span><strong>${escapeHTML(scope)}</strong></div></div>${factoryReset?factoryResetConfirmationHTML():`<div class="model-warning" style="margin-top:14px"><span>${icon('info')} ${escapeHTML(impact)}</span></div>`}`;
    footer.innerHTML=`<button class="button" data-action="cancel-imported-upgrade">${text('取消导入', 'Cancel import')}</button><button id="confirmOfflineUpgradeButton" class="button primary" data-action="confirm-offline-upgrade"${factoryReset?' disabled':''}>${icon('shield-check')}${text(factoryReset?'确认恢复出厂':'确认安装', factoryReset?'Confirm factory reset':'Confirm install')}</button>`;
    if(factoryReset)bindFactoryResetConfirmation();
    applyIcons();
  } catch(error){
    state.upgradeImportPending=false;
    state.modalDismissOnBackdrop=false;
    verifyUpgradePackage(selectedFile);
    const retryBody=document.getElementById('modalBody');
    if(retryBody)retryBody.insertAdjacentHTML('beforeend',upgradeImportStatusHTML(error.code||'UPGRADE_IMPORT_FAILED',localizeEnglishValue(error.message),false,true));
    applyIcons();
    toast(text('升级包无法导入', 'Upgrade package cannot be imported'), localizeEnglishValue(error.message), 'warning');
    return;
  }
  state.upgradeImportPending=false;
  state.modalDismissOnBackdrop=false;
}

function factoryResetConfirmationHTML() {
  return `<div class="model-warning" style="margin-top:14px"><span>${icon('triangle-alert')} ${text('将恢复 A100 和 OpenClaw 初始状态，并清除模型、通道、邮箱账户、聊天记录和应用数据。请输入 RESET 确认。', 'A100 and OpenClaw will return to their initial state. Models, channels, mail accounts, chat history, and application data will be cleared. Type RESET to confirm.')}</span></div><div style="margin-top:12px"><input id="factoryResetConfirmation" class="input" autocomplete="off" placeholder="RESET" aria-label="Factory reset confirmation"></div>`;
}

function bindFactoryResetConfirmation() {
  const input=document.getElementById('factoryResetConfirmation');
  const button=document.getElementById('confirmOfflineUpgradeButton');
  if(!input||!button)return;
  input.addEventListener('input',()=>{button.disabled=input.value.trim().toUpperCase()!=='RESET';});
}

const offlineUpgradeResumeStorageKey='a100-offline-upgrade-resume-v1';

function readOfflineUpgradeResume() {
  try {
    const value=JSON.parse(localStorage.getItem(offlineUpgradeResumeStorageKey)||'null');
    const uploadId=String(value?.uploadId||'').trim();
    if(!/^[a-f0-9]{16,64}$/i.test(uploadId))return null;
    return {uploadId,factoryReset:Boolean(value.factoryReset),reloadPending:Boolean(value.reloadPending),startedAt:String(value.startedAt||'')};
  } catch (_) {
    return null;
  }
}

function writeOfflineUpgradeResume(value) {
  try {
    localStorage.setItem(offlineUpgradeResumeStorageKey,JSON.stringify({
      uploadId:String(value?.uploadId||''),
      factoryReset:Boolean(value?.factoryReset),
      reloadPending:Boolean(value?.reloadPending),
      startedAt:String(value?.startedAt||new Date().toISOString()),
    }));
  } catch (_) { /* Backend status polling still completes when storage is unavailable. */ }
}

function clearOfflineUpgradeResume(uploadId='') {
  try {
    const current=readOfflineUpgradeResume();
    if(!uploadId||!current||current.uploadId===uploadId)localStorage.removeItem(offlineUpgradeResumeStorageKey);
  } catch (_) { /* Nothing else depends on browser persistence. */ }
}

function openOfflineUpgradeProgress(message='') {
  state.upgradeInstallPending=true;
  openModal({
    title:text('正在升级','Upgrading'),
    eyebrow:text('版本升级 / 请勿关闭','Upgrade / Keep this window open'),
    dismissOnBackdrop:false,
    context:{kind:'offline-upgrade-progress'},
    body:`<div class="empty-state"><div>${icon('loader-circle')}</div><div><h3>${text('正在升级','Upgrading')}</h3><p id="upgradeProgressMessage">${escapeHTML(message||text('正在读取升级状态。','Loading upgrade status.'))}</p></div></div>`,
    footer:'',
  });
}

function startOfflineUpgradeStatusPolling(reloadOnTerminal=true) {
  const token=++state.upgradeStatusPollToken;
  void pollOfflineUpgradeStatus(token,reloadOnTerminal);
}

async function restoreOfflineUpgradeModal() {
  if(state.upgradeResumeChecked)return;
  state.upgradeResumeChecked=true;
  const saved=readOfflineUpgradeResume();
  try {
    const status=await apiFetch('/api/v1/system/upgrade/status');
    const phase=String(status?.phase||'idle');
    const active=!['idle','committed','rolled_back','failed'].includes(phase);
    const statusID=String(status?.id||'').trim();
    if(active&&statusID) {
      const transaction=saved?.uploadId===statusID?saved:{uploadId:statusID,factoryReset:false,reloadPending:false,startedAt:new Date().toISOString()};
      state.pendingUpgrade={uploadId:statusID,factoryReset:transaction.factoryReset};
      writeOfflineUpgradeResume(transaction);
      state.upgradeStatusUpdatedAt='';
      state.upgradeStatusObservedAt=Date.now();
      state.upgradeStatusStaleNotified=false;
      openOfflineUpgradeProgress(offlineUpgradeStatusText(status.message,status.errorCode)||text('升级仍在进行，请勿重复提交。','Upgrade is still running. Do not submit it again.'));
      startOfflineUpgradeStatusPolling(!transaction.reloadPending);
      return;
    }
    if(saved&&statusID===saved.uploadId&&['committed','rolled_back','failed'].includes(phase)) {
      clearOfflineUpgradeResume(saved.uploadId);
      state.upgradeInstallPending=false;
      state.pendingUpgrade=null;
      const successful=phase==='committed';
      const title=successful?text('升级完成','Upgrade complete'):text('升级未完成','Upgrade did not complete');
      const detail=offlineUpgradeStatusText(status.message,status.errorCode)||title;
      openModal({
        title,
        eyebrow:text('版本升级 / 最终结果','Upgrade / Final result'),
        dismissOnBackdrop:false,
        body:`<div class="empty-state"><div>${icon(successful?'check-circle-2':'triangle-alert')}</div><div><h3>${escapeHTML(title)}</h3><p>${escapeHTML(detail)}</p></div></div>`,
        footer:`<button class="button" data-action="close-modal">${text('关闭','Close')}</button>`,
      });
      toast(title,detail,successful?'success':'warning');
      return;
    }
    if(saved)clearOfflineUpgradeResume(saved.uploadId);
  } catch (_) {
    // A newly restarted Web process may need a moment before its API is ready.
    if(saved) {
      state.upgradeResumeChecked=false;
      window.setTimeout(()=>void restoreOfflineUpgradeModal(),1000);
    }
  }
}

async function cancelImportedOfflineUpgrade() {
  const uploadId=state.pendingUpgrade?.uploadId;
  if(!uploadId){closeModal();return;}
  try {
    await apiFetch(`/api/v1/system/upgrade/import/${encodeURIComponent(uploadId)}`,{method:'DELETE'});
    state.pendingUpgrade=null;
    state.selectedUpgradeFile=null;
    closeModal();
    toast(text('升级包已取消导入','Upgrade package import cancelled'),text('已释放导入升级包占用的本地空间。','Local space used by the imported upgrade package has been released.'),'success');
  } catch(error) {
    toast(text('无法取消升级包','Could not cancel upgrade package'),localizeEnglishValue(error.message),'warning');
  }
}

async function confirmOfflineUpgrade() {
  const uploadId=state.pendingUpgrade?.uploadId;
  if(!uploadId)return;
  if(state.pendingUpgrade?.factoryReset && document.getElementById('factoryResetConfirmation')?.value.trim().toUpperCase()!=='RESET')return;
	writeOfflineUpgradeResume({uploadId,factoryReset:Boolean(state.pendingUpgrade?.factoryReset),reloadPending:false,startedAt:new Date().toISOString()});
	openOfflineUpgradeProgress(text('正在提交升级任务。','Submitting upgrade task.'));
	state.upgradeStatusUpdatedAt='';
	state.upgradeStatusObservedAt=Date.now();
	state.upgradeStatusStaleNotified=false;
  try {
    await apiFetch('/api/v1/system/upgrade/install',{method:'POST',body:JSON.stringify({uploadId})});
    startOfflineUpgradeStatusPolling(true);
  } catch(error) {
    // The detached worker may stop Web before its acceptance response arrives.
    // A lost connection cannot prove that the upgrade did not start.
    if(!error.status) {
      startOfflineUpgradeStatusPolling(true);
      return;
    }
    clearOfflineUpgradeResume(uploadId);
    state.upgradeInstallPending=false;
    state.modalDismissOnBackdrop=true;
    showOfflineUpgradeResult(text('升级未启动', 'Upgrade did not start'),error.message,false);
    toast(text('升级未启动', 'Upgrade did not start'),localizeEnglishValue(error.message),'warning');
  }
}

function offlineUpgradeStatusText(value, errorCode='') {
  const message=String(value||'');
  if(state.lang!=='en')return message;
  // Failure codes are the stable contract between the root-owned Helper and
  // the browser. Prefer them to the Chinese diagnostic message so wording
  // changes in the Helper cannot leak Chinese into the English interface.
  const failures={
    UPGRADE_GATEWAY_RESTORE_FAILED:'Upgrade failed. A100 Web recovered, but OpenClaw Gateway did not recover. Check the upgrade log.',
    UPGRADE_OLD_WEB_RESTART_FAILED:'Upgrade failed. The original program was preserved, but A100 Web did not recover. Check the upgrade log.',
    UPGRADE_ROLLBACK_FAILED:'Upgrade failed. Rollback or service recovery did not complete. Check the upgrade log and run the recovery command.',
    UPGRADE_VALIDATION_FAILED:'Upgrade validation failed. The current version was not replaced.',
    UPGRADE_PREPARE_FAILED:'Upgrade preparation failed. The current version was not replaced.',
    UPGRADE_REPLACE_FAILED:'Upgrade replacement failed. Recovery is in progress or the original version was restored.',
    UPGRADE_RESTART_FAILED:'Upgrade restart failed. Recovery is in progress or the original version was restored.',
    UPGRADE_INSTALL_FAILED:'Upgrade failed. The current version was not replaced.',
    UPGRADE_ROLLED_BACK:'Upgrade failed. The original version was restored.',
    UPGRADE_CLEANUP_FAILED:'Upgrade completed, but temporary upgrade files could not be removed. Check the upgrade log.',
  };
  const translations={
    '管理员授权已确认，正在启动升级任务':'Administrator authorization confirmed. Starting the upgrade task.',
    '管理员授权已确认，正在校验升级包':'Administrator authorization confirmed. Validating the upgrade package.',
	'管理员授权已确认，正在校验恢复出厂升级包':'Administrator authorization confirmed. Validating the factory-reset package.',
    '升级包校验通过，正在准备暂存':'Package verified. Preparing the staged program.',
    '新版本已完成只读验收，正在等待服务排空':'New version validated. Waiting for active requests to finish.',
    '正在检查 OpenClaw Gateway 服务所有权':'Checking OpenClaw Gateway service ownership.',
    '正在停止 A100 Web 服务；OpenClaw Gateway 保持运行':'Stopping A100 Web. OpenClaw Gateway remains running.',
	'正在停止 A100 Web 和 OpenClaw Gateway，准备更新受管智能体插件':'Stopping A100 Web and OpenClaw Gateway. Preparing the managed Agent plugin update.',
	'正在停止 A100 Web 和 OpenClaw Gateway，准备恢复出厂':'Stopping A100 Web and OpenClaw Gateway. Preparing the factory reset.',
    '正在原子替换 A100 Web 程序':'Replacing the A100 Web program.',
	'正在原子替换 A100 Web 和受管智能体插件':'Replacing the A100 Web program and managed Agent plugins.',
	'正在启动 OpenClaw Gateway 并验证受管智能体插件':'Starting OpenClaw Gateway and validating managed Agent plugins.',
	'正在启动新版本 A100 Web 服务':'Starting the new A100 Web service.',
	'新版本服务已启动，正在确认运行稳定性':'The new service has started. Confirming stability.',
	'恢复出厂包校验通过，正在完成新运行时只读验收':'Factory-reset package verified. Completing read-only runtime validation.',
	'新运行时已完成只读验收，正在等待服务排空':'New runtime validated. Waiting for active requests to finish.',
	'正在替换 A100、OpenClaw 和受管插件，并清空应用数据':'Replacing A100, OpenClaw, and managed plugins, then clearing application data.',
	'正在创建并校验恢复出厂后的数据目录':'Creating and validating the factory-reset data directories.',
	'正在初始化恢复出厂后的 OpenClaw Gateway':'Initializing the factory-reset OpenClaw Gateway.',
	'正在启动恢复出厂后的 A100 Web 服务':'Starting the factory-reset A100 Web service.',
	'恢复出厂升级未通过验收，正在恢复原版本和原数据':'Factory-reset validation failed. Restoring the original runtime and data.',
	'恢复出厂升级完成，新版本服务运行正常':'Factory-reset upgrade complete. The new service is healthy.',
	'恢复出厂升级失败，已恢复原版本和原数据':'Factory-reset upgrade failed. The original runtime and data have been restored.',
	'恢复出厂升级失败，A100 Web 已恢复；OpenClaw Gateway 未恢复，请检查升级日志':'Factory-reset upgrade failed. A100 Web recovered, but OpenClaw Gateway did not recover. Check the upgrade log.',
	'恢复出厂升级失败，OpenClaw Gateway 已恢复；A100 Web 未恢复，请检查升级日志':'Factory-reset upgrade failed. OpenClaw Gateway recovered, but A100 Web did not recover. Check the upgrade log.',
	'恢复出厂升级在替换前中断，已保留原版本和原数据':'Factory-reset upgrade was interrupted before replacement. The original runtime and data were preserved.',
    '升级未通过验收，正在恢复原版本和 Web 服务':'Upgrade validation failed. Restoring the original version and Web service.',
    '升级完成，新版本服务运行正常':'Upgrade complete. The new service is healthy.',
    '升级失败，已恢复原版本':'Upgrade failed. The original version has been restored.',
	'升级失败，A100 Web 已恢复；OpenClaw Gateway 未恢复，请检查升级日志':'Upgrade failed. A100 Web recovered, but OpenClaw Gateway did not recover. Check the upgrade log.',
    '升级在替换前中断，已保留原版本':'Upgrade interrupted before replacement. The original version has been preserved.',
    '升级失败，未替换当前版本':'Upgrade failed. The current version was not replaced.',
    '升级失败，原程序已保留但服务恢复失败，请检查升级日志':'Upgrade failed. The original program was preserved, but service recovery failed. Check the upgrade log.',
    '升级失败，原程序已保留但服务未就绪，请检查升级日志':'Upgrade failed. The original program was preserved, but the service is not ready. Check the upgrade log.',
    '升级失败，回滚或旧服务恢复未完成，请检查升级日志并执行恢复命令':'Upgrade failed. Rollback or service recovery is incomplete. Check the upgrade log and run the recovery command.',
  };
  return translations[message]||failures[errorCode]||localizeEnglishValue(message);
}

function showOfflineUpgradeResult(title,message,successful) {
  state.modalDismissOnBackdrop=false;
  const body=document.getElementById('modalBody');
  const footer=document.getElementById('modalFooter');
  if(body)body.innerHTML=`<div class="empty-state"><div>${icon(successful?'check-circle-2':'triangle-alert')}</div><div><h3>${escapeHTML(title)}</h3><p>${escapeHTML(message)}</p></div></div>`;
  if(footer)footer.innerHTML=`<button class="button" data-action="close-modal">${text('关闭', 'Close')}</button>`;
  applyIcons();
}

async function pollOfflineUpgradeStatus(token=state.upgradeStatusPollToken,reloadOnTerminal=true) {
  if(token!==state.upgradeStatusPollToken)return;
  const message=document.getElementById('upgradeProgressMessage');
  try {
    const status=await apiFetch('/api/v1/system/upgrade/status');
	const expectedID=state.pendingUpgrade?.uploadId;
	if(expectedID && status.id && status.id!==expectedID) {
		if(message)message.textContent=text('尚未读取到本次升级事务，正在等待确认；请勿重复提交。','Waiting for this upgrade transaction to be confirmed. Do not submit it again.');
		if(state.upgradeStatusObservedAt && Date.now()-state.upgradeStatusObservedAt>120000 && message) {
			message.textContent=text('超过 2 分钟未读取到本次升级事务，请检查升级日志确认是否已受理。','This upgrade transaction has not been found for over 2 minutes. Check the upgrade log to confirm whether it was accepted.');
		}
		window.setTimeout(()=>void pollOfflineUpgradeStatus(token,reloadOnTerminal),1000);
		return;
	}
	if(status.phase==='idle') {
		clearOfflineUpgradeResume(state.pendingUpgrade?.uploadId);
		state.upgradeInstallPending=false;
		state.modalDismissOnBackdrop=true;
		state.pendingUpgrade=null;
		const detail=text('未读取到已受理的升级事务；升级未开始，请查看升级日志后重新确认。','No accepted upgrade transaction was found. The upgrade did not start; check the upgrade log before confirming again.');
		showOfflineUpgradeResult(text('升级未启动','Upgrade did not start'),detail,false);
		toast(text('升级未启动','Upgrade did not start'),detail,'warning');
		return;
	}
	if(status.updatedAt && status.updatedAt!==state.upgradeStatusUpdatedAt) {
		state.upgradeStatusUpdatedAt=status.updatedAt;
		state.upgradeStatusObservedAt=Date.now();
		state.upgradeStatusStaleNotified=false;
	}
	    let detail=offlineUpgradeStatusText(status.message,status.errorCode)||text('正在升级，请勿关闭应用。','Upgrade in progress. Do not close the application.');
	    if(status.recoverySuggested)detail=text('升级状态长时间未更新。关闭并重新启动 A100 后系统会自动恢复或回滚；请勿重复导入。','Upgrade status has not changed for a long time. Restart A100 to automatically recover or roll back; do not import another package.');
	    if(status.cleanupWarning)detail+=` ${text('升级已完成，但临时升级文件尚待清理。','The upgrade completed, but temporary upgrade files still need cleanup.')}`;
    if(message)message.textContent=`${Number(status.progress)||0}% · ${detail}`;
    if(['committed','rolled_back','failed'].includes(status.phase)) {
      const successful=status.phase==='committed';
      const title=successful?text('升级完成','Upgrade complete'):text('升级未完成','Upgrade did not complete');
      const completedID=String(status.id||state.pendingUpgrade?.uploadId||'');
      if(reloadOnTerminal) {
        const saved=readOfflineUpgradeResume();
        writeOfflineUpgradeResume({...(saved||{}),uploadId:completedID,factoryReset:Boolean(saved?.factoryReset),reloadPending:true});
        if(message)message.textContent=successful?text('升级完成，正在重新载入新版本界面。','Upgrade complete. Reloading the new interface.'):text('升级已结束，正在重新载入界面以显示最终结果。','Upgrade finished. Reloading the interface to show the final result.');
        window.setTimeout(()=>window.location.reload(),500);
        return;
      }
      clearOfflineUpgradeResume(completedID);
      state.upgradeInstallPending=false;
      state.modalDismissOnBackdrop=true;
      state.pendingUpgrade=null;
      showOfflineUpgradeResult(title,detail,successful);
      toast(title,detail,successful?'success':'warning');
      return;
    }
	if(state.upgradeStatusObservedAt && Date.now()-state.upgradeStatusObservedAt>120000) {
		state.upgradeStatusStaleNotified=true;
		if(message)message.textContent=text('升级进度超过 2 分钟未更新。系统仍会继续恢复或回滚，请查看升级日志。','Upgrade progress has not changed for over 2 minutes. The system will continue recovery or rollback; check the upgrade log.');
	}
  } catch (_) {
    if(!state.upgradeStatusStaleNotified && state.upgradeStatusObservedAt && Date.now()-state.upgradeStatusObservedAt>120000) {
      state.upgradeStatusStaleNotified=true;
      if(message)message.textContent=text('升级状态超过 2 分钟不可读取。系统仍会继续恢复或回滚，请查看升级日志。','Upgrade status has been unavailable for over 2 minutes. The system will continue recovery or rollback; check the upgrade log.');
    } else if(message) {
      message.textContent=text('A100 Web 正在切换版本，等待服务恢复。','A100 Web is switching versions. Waiting for service recovery.');
    }
  }
  window.setTimeout(()=>void pollOfflineUpgradeStatus(token,reloadOnTerminal),1000);
}

async function showUpgradeHistory() {
  try {
    const result=await apiFetch('/api/v1/system/upgrade/history');
    const items=Array.isArray(result.items)?result.items.map(item=>{
      if(!item||typeof item!=='object')return item;
      return {...item,message:offlineUpgradeStatusText(item.message,item.errorCode)};
    }):[];
    openModal({title:text('升级记录','Upgrade history'),eyebrow:text('版本升级 / 审计日志','Upgrade / Audit log'),body:items.length?`<pre>${escapeHTML(JSON.stringify(items,null,2))}</pre>`:`<div class="empty-state">${icon('history')}<div><h3>${text('暂无升级记录','No upgrade history')}</h3><p>${text('尚未执行过后端离线升级。','No offline backend upgrade has been performed yet.')}</p></div></div>`,footer:`<button class="button" data-action="close-modal">${text('关闭','Close')}</button>`});
  }
  catch(error){toast(text('升级记录读取失败','Failed to load upgrade history'),localizeEnglishValue(error.message),'warning');}
}

function renderAgents() {
  const filtered = agents.map((agent, index) => ({ agent, index })).filter(({ agent }) => state.agentCategory === 'all' || agent[2] === state.agentCategory);
  const managedAgents = businessOpenClawAgents();
  return `<div class="page-stack">
    ${!state.modelConfigured ? `<div class="model-warning"><span>${icon('triangle-alert')} 当前尚未完成模型配置，智能体不能发起真实调用。</span><button class="button small" data-page="settings">进入模型设置</button></div>` : ''}
    <section class="agents-summary panel">
      <div><h2>🤖 24 个专业智能体，对应 24 个 OpenClaw Agent</h2><p>每个智能体保留独立初始化配置、技能和会话记录，由系统协调器统一组织本地证据与专业回复。</p></div>
      <div class="inline-actions"><button class="button" data-action="agent-manage">${icon('sliders-horizontal')}智能体管理</button><button class="button primary" data-action="weekly-report">${icon('file-clock')}生成本周周报</button></div>
    </section>
    <div class="toolbar">
      <div class="filter-row agent-category-tabs">
        ${[['all','全部 24'],['trade','贸易与出口 8'],['retail','门店与产品 6'],['market','市场分析 4'],['support','客户与支持 6']].map(([k,l]) => `<button class="filter-chip ${state.agentCategory===k?'active':''}" data-agent-category="${k}">${l}</button>`).join('')}
      </div>
      <span class="spacer"></span>
      <label class="field-search">${icon('search')}<input id="agentSearch" placeholder="搜索智能体名称或能力"></label>
    </div>
    <section class="agent-grid" id="agentGrid">
      ${filtered.map(({ agent: a, index }) => { const live = managedAgents.find(item => item.identityName === a[0]); const available = state.openClawAgents === null || Boolean(live); return `<article class="agent-card" data-agent-search="${a[0]} ${a[1]} ${a[4]}"><div class="agent-top"><span class="agent-icon agent-emoji" aria-hidden="true">${emojiIcon(agentEmojis[index], agentFallbackIcons[index] || a[3] || 'bot')}</span><div class="agent-title"><h3>${a[0]}</h3><span>${a[1]}${live?.model ? ` · ${escapeHTML(live.model)}` : ''}</span></div><span class="status-dot ${state.modelConfigured&&available?'online':'warning'}"></span></div><p>${a[4]}</p><div class="prompt-list">${a[5].map(p => `<button data-action="agent-chat" data-agent="${index}" data-prompt="${p}">${p}</button>`).join('')}</div><div class="agent-foot"><span class="secondary-text">OpenClaw · ${state.modelConfigured&&available?'已注册':'待核验'}</span><button class="link-button" data-action="agent-chat" data-agent="${index}">开始对话</button></div></article>`; }).join('')}
    </section>
  </div>`;
}

function customerRows() {
  const rows = customers.filter(c => {
    if (c.archived) return false;
    const query = state.customerSearch.toLowerCase();
    return (!query || Object.values(c).join(' ').toLowerCase().includes(query)) && (state.customerType === 'all' || c.type === state.customerType) && (state.customerCountry === 'all' || c.country === state.customerCountry);
  });
  return sortRows(rows, state.customerSort, {
    orders: customer => Number(customer.orders || 0),
    total: customer => moneyNumber(customer.total),
    updated: customer => customer.updated,
  });
}

function renderCustomers() {
  const rows = customerRows();
  return `<div class="page-stack">
    <div class="page-intro"><div><h2>👥 客户档案</h2><p>客户是报价单、订单、单据和产品关系的业务中心。</p></div><div class="toolbar"><button class="button" data-action="export-customers">${icon('file-down')}导出 Excel</button><button class="button primary" data-action="new-customer">${icon('plus')}新建客户</button></div></div>
    <div class="toolbar">
      <label class="field-search">${icon('search')}<input id="customerSearch" value="${state.customerSearch}" placeholder="搜索客户、联系人、国家"></label>
      <select class="select" id="customerType"><option value="all">全部类型</option>${customerTypeOptions().map(({value,label})=>`<option value="${escapeAttr(value)}" ${state.customerType===value?'selected':''}>${escapeHTML(label)}</option>`).join('')}</select>
      <select class="select" id="customerCountry"><option value="all">全部国家</option>${countryOptions().map(({value,label})=>`<option value="${escapeAttr(value)}" ${state.customerCountry===value?'selected':''}>${escapeHTML(label)}</option>`).join('')}</select>
      <span class="spacer"></span><span class="selection-count">已选 ${state.selectedRows.customers.size} 项</span><button class="button ghost" data-action="column-settings">${icon('columns-3')}列表字段</button>
    </div>
    <div class="data-wrap"><table class="data-table" id="customerTable"><thead><tr><th>${selectAllCheckbox('customers','客户')}</th><th>客户</th><th>类型</th><th>国家</th><th>城市</th><th>联系人</th><th>电话</th><th>邮箱</th><th>网站</th><th>负责人</th><th>来源</th><th>${sortHeader('订单数量','customer','orders',state.customerSort)}</th><th>${sortHeader('累计金额','customer','total',state.customerSort)}</th><th>评级</th><th>${sortHeader('最近更新','customer','updated',state.customerSort)}</th><th>操作</th></tr></thead><tbody>
      ${rows.map(c=>`<tr><td>${rowCheckbox('customers',c.id,c.name)}</td><td><button class="link-button primary-cell" data-action="customer-detail" data-id="${escapeAttr(c.id)}"><span class="avatar">${escapeHTML(c.name.slice(0,2).toUpperCase())}</span><span><strong>${escapeHTML(c.name)}</strong><small>${escapeHTML(c.id)}</small></span></button></td><td>${escapeHTML(localizedCustomerType(c.type))}</td><td>${escapeHTML(localizedCountry(c.country))}</td><td>${escapeHTML(c.city || '未填写')}</td><td><span class="primary-cell"><span><strong>${escapeHTML(c.contact)}</strong><small>${escapeHTML(c.email)}</small></span></span></td><td>${escapeHTML(c.phone || '未填写')}</td><td>${escapeHTML(c.email || '未填写')}</td><td>${escapeHTML(c.website || '未填写')}</td><td>${escapeHTML(c.owner || '未填写')}</td><td>${escapeHTML(c.source || '未填写')}</td><td>${c.orders}</td><td>${escapeHTML(c.total)}</td><td>${badge(c.rating)}</td><td>${escapeHTML(formatLocalizedDateTime(c.updated) || '未记录')}</td><td><span class="table-actions"><button class="table-icon" data-action="customer-detail" data-id="${escapeAttr(c.id)}" title="查看">${icon('eye')}</button><button class="table-icon" data-action="edit-customer" data-id="${escapeAttr(c.id)}" title="编辑">${icon('pencil')}</button><button class="table-icon" data-action="customer-more" data-id="${escapeAttr(c.id)}" title="更多">${icon('ellipsis')}</button></span></td></tr>`).join('') || `<tr><td colspan="16"><div class="empty-state">${icon('search-x')}<div><h3>未找到客户</h3><p>请调整搜索词或筛选条件。</p></div></div></td></tr>`}
    </tbody></table></div>
    <div class="pagination"><span>共 ${rows.length} 条记录 · 每页 20 条</span><div><button class="button small ghost" disabled>${icon('chevron-left')}</button><button class="button small" data-action="pagination-current">1</button><button class="button small ghost" disabled>${icon('chevron-right')}</button></div></div>
  </div>`;
}

function renderLeads() {
  const query = state.leadSearch.trim().toLowerCase();
  const rows = sortRows(leads.filter(l => (!l.archived) && (!query || [l.id, l.name, l.contact, l.email, l.phone, l.country].join(' ').toLowerCase().includes(query)) && (state.leadType === 'all' || l.type === state.leadType) && (state.leadCountry === 'all' || l.country === state.leadCountry) && (state.leadStatus === 'all' || (state.leadStatus === 'converted' ? l.converted : !l.converted))), state.leadSort, { createdAt: item => timestampValue(item.createdAt), updated: item => timestampValue(item.updated), score: item => Number(item.score || 0) });
  return `<div class="page-stack">
    <div class="page-intro"><div><h2>🎯 线索库</h2><p>从本地客户发现或公开来源整合的客户线索，支持转化为正式客户。</p></div><div class="toolbar"><button class="button primary" data-action="new-lead">${icon('plus')}新建线索</button></div></div>
    <div class="toolbar">
      <label class="field-search">${icon('search')}<input id="leadSearch" value="${escapeAttr(state.leadSearch)}" placeholder="搜索线索、国家、联系人"></label>
      <select class="select" id="leadType"><option value="all">全部类型</option>${customerTypeOptions().map(({value,label})=>`<option value="${escapeAttr(value)}" ${state.leadType===value?'selected':''}>${escapeHTML(label)}</option>`).join('')}</select>
      <select class="select" id="leadCountry"><option value="all">全部国家</option>${countryOptions().map(({value,label})=>`<option value="${escapeAttr(value)}" ${state.leadCountry===value?'selected':''}>${escapeHTML(label)}</option>`).join('')}</select>
      <select class="select" id="leadStatus"><option value="all">全部状态</option><option value="pending" ${state.leadStatus==='pending'?'selected':''}>待跟进</option><option value="converted" ${state.leadStatus==='converted'?'selected':''}>已转换</option></select>
    </div>
    <div class="data-wrap"><table class="data-table"><thead><tr><th>线索</th><th>类型</th><th>国家</th><th>城市</th><th>联系人</th><th>电话</th><th>邮箱</th><th>网站</th><th>来源</th><th>${sortHeader('评分','lead','score',state.leadSort)}</th><th>${sortHeader('创建时间','lead','createdAt',state.leadSort)}</th><th>${sortHeader('更新时间','lead','updated',state.leadSort)}</th><th>状态</th><th>操作</th></tr></thead><tbody>
      ${rows.map(l=>`<tr><td><button class="link-button primary-cell" data-action="lead-detail" data-id="${escapeAttr(l.id)}"><span class="avatar">${escapeHTML(l.name.slice(0,2).toUpperCase())}</span><span><strong>${escapeHTML(l.name)}</strong><small>${escapeHTML(l.id)}</small></span></button></td><td>${escapeHTML(localizedCustomerType(l.type) || '未填写')}</td><td>${escapeHTML(localizedCountry(l.country) || '未填写')}</td><td>${escapeHTML(l.city || '未填写')}</td><td>${escapeHTML(l.contact || '未填写')}</td><td>${escapeHTML(l.phone || '未填写')}</td><td>${escapeHTML(l.email || '未填写')}</td><td>${escapeHTML(l.website || '未填写')}</td><td>${escapeHTML(l.source || '未填写')}</td><td>${l.score ? l.score + ' 分' : '待核实'}</td><td>${escapeHTML(formatLocalizedDateTime(l.createdAt) || '未记录')}</td><td>${escapeHTML(formatLocalizedDateTime(l.updated) || '未记录')}</td><td>${l.converted ? '<span class="badge green">已转换</span>' : '<span class="badge neutral">待跟进</span>'}</td><td><span class="table-actions"><button class="table-icon" data-action="lead-detail" data-id="${escapeAttr(l.id)}" title="查看">${icon('eye')}</button><button class="table-icon" data-action="edit-lead" data-id="${escapeAttr(l.id)}" title="编辑">${icon('pencil')}</button>${!l.converted ? `<button class="table-icon" data-action="convert-lead" data-id="${escapeAttr(l.id)}" title="转为客户">${icon('arrow-right')}</button>` : ''}<button class="table-icon" data-action="delete-lead" data-id="${escapeAttr(l.id)}" title="删除">${icon('trash-2')}</button></span></td></tr>`).join('') || `<tr><td colspan="14"><div class="empty-state">${icon('search-x')}<div><h3>未找到线索</h3><p>请调整搜索词或筛选条件。</p></div></div></td></tr>`}
    </tbody></table></div>
  </div>`;
}

function renderQuotes() {
  const query = state.quoteSearch.trim().toLowerCase();
  const visible = sortRows(quotes.filter(q => (!query || [q.id, q.subject, q.customer, q.products].join(' ').toLowerCase().includes(query)) && (state.quoteStatus === 'all' || q.status === state.quoteStatus) && (!state.quoteDateFrom || q.valid >= state.quoteDateFrom) && (!state.quoteDateTo || q.valid <= state.quoteDateTo)), state.quoteSort, { value: quote => moneyNumber(quote.value), updated: quote => quote.updated });
  return `<div class="page-stack">
    <div class="page-intro"><div><h2>📄 报价单管理</h2><p>从客户和产品生成报价，接受后可完整转为订单。</p></div><div class="toolbar"><button class="button" data-action="template-center" data-kind="quote">${icon('layout-template')}模板管理</button><button class="button primary" data-action="new-quote">${icon('plus')}新建报价单</button></div></div>
    <section class="metric-grid" style="grid-template-columns:repeat(4,1fr)">${[['全部报价',42,'files','all'],['草稿',8,'file-pen-line','Draft'],['待客户确认',12,'send','Delivered'],['本月已接受',14,'badge-check','Accepted']].map(([l,v,i,status])=>`<button class="metric-button" data-action="quote-metric-filter" data-status="${status}"><span class="metric-icon">${icon(i)}</span><span><strong class="metric-number">${v}</strong><span class="metric-label">${l}</span></span></button>`).join('')}</section>
    <div class="toolbar"><label class="field-search">${icon('search')}<input id="quoteSearch" value="${escapeAttr(state.quoteSearch)}" placeholder="搜索报价编号、客户或产品"></label><select class="select" id="quoteStatus"><option value="all">全部状态</option>${[['Draft','草稿'],['Delivered','已发送'],['Accepted','已接受'],['Rejected','已拒绝']].map(([v,l])=>`<option value="${v}" ${state.quoteStatus===v?'selected':''}>${l}</option>`).join('')}</select><button class="button ghost" data-action="quote-date-filter">${icon('calendar-days')}有效期</button><span class="result-count">${visible.length} 条 · 已选 ${state.selectedRows.quotes.size} 项</span><span class="spacer"></span><div class="segmented"><button class="${state.quoteView==='table'?'active':''}" data-quote-view="table" title="表格视图">${icon('list')}</button><button class="${state.quoteView==='kanban'?'active':''}" data-quote-view="kanban" title="看板视图">${icon('columns-3')}</button></div></div>
    ${state.quoteView === 'table' ? renderQuoteTable(visible) : renderQuoteKanban(visible)}
  </div>`;
}

function renderQuoteTable(rows=quotes) {
  return `<div class="data-wrap"><table class="data-table"><thead><tr><th>${selectAllCheckbox('quotes','报价单')}</th><th>报价编号</th><th>主题 / 客户</th><th>产品</th><th>${sortHeader('金额','quote','value',state.quoteSort)}</th><th>有效期</th><th>更新时间</th><th>负责人</th><th>状态</th><th>操作</th></tr></thead><tbody>${rows.map(q=>`<tr><td>${rowCheckbox('quotes',q.id,q.id)}</td><td><button class="link-button" data-action="quote-detail" data-id="${escapeAttr(q.id)}">${escapeHTML(q.id)}</button></td><td><span class="primary-cell"><span><strong>${escapeHTML(q.subject)}</strong><small>${escapeHTML(q.customer)}</small></span></span></td><td>${escapeHTML(q.products)}</td><td><strong>${escapeHTML(q.value)}</strong></td><td>${escapeHTML(q.valid)}</td><td>${escapeHTML(q.updated)}</td><td>${escapeHTML(q.owner)}</td><td>${badge(q.status)}</td><td><span class="table-actions"><button class="table-icon" data-action="quote-detail" data-id="${escapeAttr(q.id)}" title="查看">${icon('eye')}</button><button class="table-icon" data-action="download-quote" data-id="${escapeAttr(q.id)}" title="下载">${icon('download')}</button><button class="table-icon" data-action="edit-quote" data-id="${escapeAttr(q.id)}" title="编辑">${icon('pencil')}</button><button class="table-icon" data-action="delete-quote" data-id="${escapeAttr(q.id)}" title="删除">${icon('trash-2')}</button></span></td></tr>`).join('') || `<tr><td colspan="10"><div class="empty-state">${icon('search-x')}<div><h3>未找到报价单</h3><p>请调整搜索或状态筛选。</p></div></div></td></tr>`}</tbody></table></div>`;
}

function renderQuoteKanban(rows=quotes) {
  return `<section class="kanban">${[['Draft','草稿'],['Delivered','已发送'],['Accepted','已接受'],['Rejected','已拒绝']].map(([status,label])=>`<div class="kanban-column"><header class="kanban-head"><strong>${label}</strong><span>${rows.filter(q=>q.status===status).length}</span></header><div class="kanban-body">${rows.filter(q=>q.status===status).map(q=>`<button class="kanban-card" data-action="quote-detail" data-id="${escapeAttr(q.id)}"><h4>${escapeHTML(q.subject)}</h4><p>${escapeHTML(q.customer)} · ${escapeHTML(q.id)}</p><span class="amount">${escapeHTML(q.value)}</span></button>`).join('') || `<div class="empty-state" style="min-height:100px;padding:10px"><p>暂无记录</p></div>`}</div></div>`).join('')}</section>`;
}

function renderOrders() {
  const query = state.orderSearch.trim().toLowerCase();
  const visible = sortRows(orders.filter(o => (!query || [o.id, o.customer, o.quote, o.products].join(' ').toLowerCase().includes(query)) && (state.orderStatus === 'all' || o.status === state.orderStatus) && (!state.orderDateFrom || o.delivery >= state.orderDateFrom) && (!state.orderDateTo || o.delivery <= state.orderDateTo)), state.orderSort, { value: order => moneyNumber(order.value), updated: order => order.updated });
  return `<div class="page-stack">
    <div class="page-intro"><div><h2>📦 订单生命周期</h2><p>订单只承载业务流程与数据快照，不单独维护模板；生成单据请到单据模块关联订单后操作。</p></div><div class="toolbar"><button class="button" data-action="template-center" data-kind="order">${icon('info')}订单说明</button><button class="button primary" data-action="new-order">${icon('plus')}新建订单</button></div></div>
    <div class="toolbar"><label class="field-search">${icon('search')}<input id="orderSearch" value="${escapeAttr(state.orderSearch)}" placeholder="搜索订单、客户或产品"></label><select class="select" id="orderStatus"><option value="all">全部状态</option>${[['Confirmed','已确认'],['Paid','已付款'],['Production','生产中'],['Shipped','已发运'],['Completed','已完成']].map(([v,l])=>`<option value="${v}" ${state.orderStatus===v?'selected':''}>${l}</option>`).join('')}</select><button class="button ghost" data-action="order-date-filter">${icon('calendar-range')}交付日期</button><span class="result-count">${visible.length} 条 · 已选 ${state.selectedRows.orders.size} 项</span><span class="spacer"></span><span class="badge blue">${visible.filter(o=>o.status!=='Completed').length} 个进行中订单</span></div>
    <div class="data-wrap"><table class="data-table"><thead><tr><th>${selectAllCheckbox('orders','订单')}</th><th>订单编号</th><th>客户</th><th>来源报价</th><th>产品</th><th>${sortHeader('金额','order','value',state.orderSort)}</th><th>交付日期</th><th>更新时间</th><th>状态</th><th>操作</th></tr></thead><tbody>${visible.map(o=>`<tr><td>${rowCheckbox('orders',o.id,o.id)}</td><td><button class="link-button" data-action="order-detail" data-id="${escapeAttr(o.id)}">${escapeHTML(o.id)}</button></td><td>${escapeHTML(o.customer)}</td><td>${escapeHTML(o.quote||'手动创建')}</td><td>${escapeHTML(o.products)}</td><td><strong>${escapeHTML(o.value)}</strong></td><td>${escapeHTML(o.delivery)}</td><td>${escapeHTML(o.updated)}</td><td>${badge(o.status)}</td><td><span class="table-actions"><button class="table-icon" data-action="order-detail" data-id="${escapeAttr(o.id)}" title="查看">${icon('eye')}</button><button class="table-icon" data-action="edit-order" data-id="${escapeAttr(o.id)}" title="编辑">${icon('pencil')}</button><button class="table-icon" data-action="generate-docs" data-id="${escapeAttr(o.id)}" title="生成单据">${icon('files')}</button><button class="table-icon" data-action="delete-order" data-id="${escapeAttr(o.id)}" title="删除">${icon('trash-2')}</button></span></td></tr>`).join('') || `<tr><td colspan="10"><div class="empty-state">${icon('search-x')}<div><h3>未找到订单</h3><p>请调整搜索或状态筛选。</p></div></div></td></tr>`}</tbody></table></div>
  </div>`;
}

function renderDocuments() {
  const query = state.documentSearch.trim().toLowerCase();
  const visible = documents.filter(document => {
    const matchesSearch = !query || [document.id, document.type, document.customer, document.order, document.template].join(' ').toLowerCase().includes(query);
    const matchesType = state.documentType === 'all' || document.type === state.documentType;
    const matchesStatus = state.documentStatus === 'all' || document.status === state.documentStatus;
    return matchesSearch && matchesType && matchesStatus;
  });
  const filtering = Boolean(query || state.documentType !== 'all' || state.documentStatus !== 'all');
  return `<div class="page-stack">
    <div class="page-intro"><div><h2>🧾 外贸单据</h2><p>单据从客户、订单和产品数据生成，并保留模板版本和人工确认记录。</p></div><div class="toolbar"><button class="button" data-action="template-center" data-kind="document">${icon('layout-template')}模板管理</button><button class="button" data-action="generate-docs" data-id="all">${icon('copy-plus')}一键生成全套</button><button class="button primary" data-action="new-document">${icon('plus')}生成单据</button></div></div>
    <div class="toolbar document-toolbar">
      <label class="field-search">${icon('search')}<input id="documentSearch" type="search" value="${escapeAttr(state.documentSearch)}" placeholder="搜索编号、客户、订单或模板"></label>
      <select class="select" id="documentStatus"><option value="all">全部状态</option>${[['Draft','草稿'],['Review','待复核'],['Confirmed','已确认']].map(([value,label])=>`<option value="${value}" ${state.documentStatus===value?'selected':''}>${label}</option>`).join('')}</select>
      <div class="filter-row document-type-filter">${[['all','全部类型'],['PI','PI'],['CI','CI'],['PL','PL'],['报关单','报关单'],['合同','合同']].map(([value,label])=>`<button class="filter-chip ${state.documentType===value?'active':''}" data-document-type="${value}">${label}</button>`).join('')}</div>
      <span class="spacer"></span><span class="result-count">${filtering ? `筛选到 ${visible.length} / ${documents.length} 条` : `共 ${documents.length} 条`}</span>
      ${filtering ? `<button class="button ghost small" data-action="clear-document-filters">${icon('rotate-ccw')}重置</button>` : ''}
    </div>
    <div class="data-wrap"><table class="data-table"><thead><tr><th>单据编号</th><th>类型</th><th>客户</th><th>关联订单</th><th>使用模板</th><th>状态</th><th>最近更新</th><th>操作</th></tr></thead><tbody>${visible.map(d=>`<tr><td><button class="link-button" data-action="document-detail" data-id="${escapeAttr(d.id)}">${escapeHTML(d.id)}</button></td><td><span class="badge neutral">${escapeHTML(d.type)}</span></td><td>${escapeHTML(d.customer)}</td><td>${escapeHTML(d.order)}</td><td>${escapeHTML(d.template)}</td><td>${badge(d.status)}</td><td>${escapeHTML(d.updated)}</td><td><span class="table-actions"><button class="table-icon" data-action="document-detail" data-id="${escapeAttr(d.id)}" title="预览">${icon('eye')}</button><button class="table-icon" data-action="download-document" data-id="${escapeAttr(d.id)}" title="下载文件">${icon('file-down')}</button><button class="table-icon" data-action="edit-document" data-id="${escapeAttr(d.id)}" title="编辑">${icon('pencil')}</button><button class="table-icon" data-action="delete-document" data-id="${escapeAttr(d.id)}" title="删除">${icon('trash-2')}</button></span></td></tr>`).join('') || `<tr><td colspan="8"><div class="empty-state">${icon('file-search')}<div><h3>没有符合条件的单据</h3><p>请调整搜索词、单据类型或状态。</p><button class="button small" data-action="clear-document-filters">重置筛选</button></div></div></td></tr>`}</tbody></table></div>
  </div>`;
}

function renderProducts() {
  const visible = productRows();
  return `<div class="page-stack">
    <div class="page-intro"><div><h2>🚲 产品主数据</h2><p>产品被报价、订单和单据引用；停用不会影响已锁定的历史明细。</p></div><div class="toolbar"><button class="button" data-action="import-products">${icon('file-up')}批量导入</button><button class="button primary" data-action="new-product">${icon('plus')}新建产品</button></div></div>
    <div class="toolbar"><label class="field-search">${icon('search')}<input id="productSearch" value="${escapeAttr(state.productSearch)}" placeholder="搜索产品名、编码或 HS CODE"></label><select class="select" id="productCategory"><option value="all">全部类别</option>${['智能设备','智能骑行','整车方案','配件','服务'].map(v=>`<option value="${v}" ${state.productCategory===v?'selected':''}>${v}</option>`).join('')}</select><button class="button ghost" data-action="toggle-product-sort">${icon('arrow-up-down')}${state.productSort==='stockAsc'?'库存升序':'库存降序'}</button><span class="result-count">${visible.length} 条</span><span class="spacer"></span><div class="segmented"><button class="${state.productView==='grid'?'active':''}" data-product-view="grid" title="卡片视图">${icon('grid-2x2')}</button><button class="${state.productView==='table'?'active':''}" data-product-view="table" title="表格视图">${icon('list')}</button></div></div>
    ${state.productView==='grid' ? `<section class="product-grid" id="productGrid">${visible.map((p,i)=>`<article class="product-card" data-product-search="${escapeAttr(`${p.name} ${p.id} ${p.hs}`)}"><button class="product-visual" data-action="product-detail" data-id="${escapeAttr(p.id)}">${icon(i===0?'cpu':i===1?'gauge':'bike')}</button><div class="product-body"><span class="badge ${p.status==='Active'?'green':p.status==='Inactive'?'neutral':'amber'}">${productStatusLabel(p.status)}</span><h3>${escapeHTML(p.name)}</h3><span class="secondary-text">${escapeHTML(p.id)} · HS ${escapeHTML(p.hs)}</span><p>${escapeHTML(p.desc)}</p><div class="product-price"><strong>${escapeHTML(p.price)}</strong><span class="stock">库存 ${p.stock}</span></div></div></article>`).join('') || `<div class="empty-state"><p>未找到产品</p></div>`}</section>` : renderProductTable(visible)}
  </div>`;
}

function productRows() {
  const query = state.productSearch.trim().toLowerCase();
  const rows = products.filter(p => {
    const text = Object.values(p).join(' ').toLowerCase();
    return (!query || text.includes(query)) && (state.productCategory === 'all' || p.category === state.productCategory);
  });
  if (state.productSort === 'stockAsc') rows.sort((a, b) => Number(a.stock) - Number(b.stock));
  else if (state.productSort === 'stockDesc') rows.sort((a, b) => Number(b.stock) - Number(a.stock));
  else rows.sort((a, b) => String(b.updated || '').localeCompare(String(a.updated || '')));
  return rows;
}

function renderProductTable(rows=productRows()) {
  return `<div class="data-wrap"><table class="data-table"><thead><tr><th>产品编码</th><th>产品名称</th><th>类别</th><th>HS CODE</th><th>销售价</th><th>库存</th><th>更新时间</th><th>状态</th><th>操作</th></tr></thead><tbody>${rows.map(p=>`<tr><td>${escapeHTML(p.id)}</td><td><button class="link-button" data-action="product-detail" data-id="${escapeAttr(p.id)}">${escapeHTML(p.name)}</button></td><td>${escapeHTML(p.category)}</td><td>${escapeHTML(p.hs)}</td><td><strong>${escapeHTML(p.price)}</strong></td><td>${p.stock}</td><td>${escapeHTML(p.updated || '未填写')}</td><td>${badge(p.status)}</td><td><span class="table-actions"><button class="table-icon" data-action="product-detail" data-id="${escapeAttr(p.id)}" title="查看">${icon('eye')}</button><button class="table-icon" data-action="edit-product" data-id="${escapeAttr(p.id)}" title="编辑">${icon('pencil')}</button><button class="table-icon" data-action="delete-product" data-id="${escapeAttr(p.id)}" title="删除">${icon('trash-2')}</button></span></td></tr>`).join('') || `<tr><td colspan="9"><div class="empty-state"><p>未找到产品</p></div></td></tr>`}</tbody></table></div>`;
}

function supplierRows() {
  const query = state.supplierSearch.trim().toLowerCase();
  const rows = suppliers.filter(s => !query || Object.values(s).join(' ').toLowerCase().includes(query));
  if (state.supplierSort === 'company') rows.sort((a, b) => a.company.localeCompare(b.company, 'zh-CN'));
  if (state.supplierSort === 'updated') rows.sort((a, b) => b.updated.localeCompare(a.updated));
  return rows;
}

function renderSuppliers() {
  const rows = supplierRows();
  return `<div class="page-stack">
    <div class="page-intro"><div><h2>🏭 供应商档案</h2><p>维护供应商联系方式、产品能力、规格、报价和来源信息，后续可与 OEM 匹配结果关联。</p></div><div class="toolbar"><button class="button" data-action="export-suppliers">${icon('file-down')}导出</button><button class="button primary" data-action="new-supplier">${icon('plus')}新建供应商</button></div></div>
    <div class="toolbar"><label class="field-search">${icon('search')}<input id="supplierSearch" value="${escapeAttr(state.supplierSearch)}" placeholder="搜索公司、联系人、产品、来源"></label><select class="select" id="supplierSort"><option value="updated" ${state.supplierSort==='updated'?'selected':''}>最近更新</option><option value="company" ${state.supplierSort==='company'?'selected':''}>公司名称</option></select><span class="result-count">${rows.length} 条</span></div>
    <div class="data-wrap"><table class="data-table"><thead><tr><th>公司</th><th>电话</th><th>联系人</th><th>邮件</th><th>产品</th><th>规格</th><th>报价</th><th>来源</th><th>备注</th><th>操作</th></tr></thead><tbody>${rows.map(s=>`<tr><td><button class="link-button primary-cell" data-action="supplier-detail" data-id="${escapeAttr(s.id)}"><span class="avatar">${escapeHTML(s.company.slice(0,2))}</span><span><strong>${escapeHTML(s.company)}</strong><small>${escapeHTML(s.id)}</small></span></button></td><td>${escapeHTML(s.phone)}</td><td>${escapeHTML(s.contact)}</td><td>${escapeHTML(s.email)}</td><td>${escapeHTML(s.product)}</td><td>${escapeHTML(s.specification)}</td><td><strong>${escapeHTML(s.quote)}</strong></td><td><span class="badge blue">${escapeHTML(s.source)}</span></td><td>${escapeHTML(s.notes)}</td><td><span class="table-actions"><button class="table-icon" data-action="supplier-detail" data-id="${escapeAttr(s.id)}" title="查看">${icon('eye')}</button><button class="table-icon" data-action="edit-supplier" data-id="${escapeAttr(s.id)}" title="编辑">${icon('pencil')}</button><button class="table-icon" data-action="delete-supplier" data-id="${escapeAttr(s.id)}" title="删除">${icon('trash-2')}</button></span></td></tr>`).join('') || `<tr><td colspan="10"><div class="empty-state">${icon('search-x')}<div><h3>未找到供应商</h3><p>请调整搜索条件。</p></div></div></td></tr>`}</tbody></table></div>
  </div>`;
}

function newSupplierForm(supplier) {
  const s=supplier||{}; state.formContext={type:'supplier',id:s.id||''};
  openModal({title:supplier?'编辑供应商':'新建供应商',eyebrow:'供应商档案',body:`<div class="form-grid">${inputField('公司',s.company||'',true,false,'text','supplierCompany')}${inputField('电话',s.phone||'',false,false,'tel','supplierPhone')}${inputField('联系人',s.contact||'',false,false,'text','supplierContact')}${inputField('邮件',s.email||'',false,false,'email','supplierEmail')}${inputField('产品',s.product||'',false,false,'text','supplierProduct')}${inputField('规格',s.specification||'',false,false,'text','supplierSpecification')}${inputField('报价',s.quote||'',false,false,'text','supplierQuote')}${selectField('来源',['展会','电话','朋友介绍','拜访','互联网线索','客户转介绍','其它'],false,'supplierSource',s.source||'其它')}${inputField('备注',s.notes||'',false,true,'text','supplierNotes')}</div>`,footer:formFooter(supplier?'保存修改':'创建供应商','save-supplier')});
}

async function saveSupplier() {
  const company=formText('supplierCompany'); if(!company){toast('保存失败','公司名称为必填项。','warning');return;}
  const existing=suppliers.find(s=>s.id===state.formContext?.id);
  const payload={...(existing||{}),company,phone:formText('supplierPhone'),contact:formText('supplierContact'),email:formText('supplierEmail'),product:formText('supplierProduct'),specification:formText('supplierSpecification'),quote:formText('supplierQuote'),source:formText('supplierSource'),notes:formText('supplierNotes')};
  try {
    const record=await apiFetch(existing?`/api/v1/suppliers/${encodeURIComponent(existing.id)}`:'/api/v1/suppliers',{method:existing?'PATCH':'POST',body:JSON.stringify(payload)});
    upsertRecord(suppliers,record); closeModal(); renderPage(); toast(existing?'供应商已更新':'供应商已创建',`${record.company} 已保存到本地数据库。`);
  } catch(error) { toast('保存失败',error.message,'warning'); }
}

async function supplierDetail(id, tab='overview') {
  const s=suppliers.find(item=>item.id===id); if(!s)return;
  const tabs = [['overview','概览'],['activity','沟通记录']];
  const tabBar = `<div class="tabs">${tabs.map(([key,label])=>`<button class="${tab===key?'active':''}" data-action="supplier-tab" data-supplier-tab="${key}" data-supplier-id="${escapeAttr(s.id)}">${label}</button>`).join('')}</div>`;
  if (tab === 'activity' && !Array.isArray(state.supplierCommunications[id])) {
    try {
      const result = await apiFetch(`/api/v1/suppliers/${encodeURIComponent(id)}/communications`);
      state.supplierCommunications[id] = result.items || [];
    } catch (error) {
      toast('沟通记录加载失败',error.message,'warning');
      state.supplierCommunications[id] = [];
    }
  }
  const communications = state.supplierCommunications[id] || [];
  let content = '';
  if (tab === 'overview') {
    content = `<div class="detail-grid" style="margin-top:15px">${[['公司',s.company],['电话',s.phone],['联系人',s.contact],['邮件',s.email],['产品',s.product],['规格',s.specification],['报价',s.quote],['来源',s.source],['备注',s.notes],['更新时间',s.updated]].map(([l,v])=>`<div class="detail-field"><label>${l}</label><strong>${escapeHTML(v||'未填写')}</strong></div>`).join('')}</div>`;
  } else if (tab === 'activity') {
    content = `<div class="spread communication-head"><div><strong>历史沟通记录</strong><p class="secondary-text">记录只能追加，不能修改或删除。</p></div><button class="button primary small" data-action="new-supplier-communication" data-id="${escapeAttr(s.id)}">${icon('message-square-plus')}新增沟通</button></div>${communications.length?`<div class="timeline communication-timeline">${communications.map(item=>`<div class="timeline-item"><div class="spread"><h4>${escapeHTML(item.subject||item.type)}</h4><span class="badge blue">${escapeHTML(item.type)}</span></div><p class="communication-content">${escapeHTML(item.content)}</p><small>${escapeHTML(String(item.occurredAt||'').replace('T',' '))}${item.contact?` · ${escapeHTML(item.contact)}`:''} · 由 ${escapeHTML(item.createdBy)} 记录</small></div>`).join('')}</div>`:`<div class="empty-state panel">${icon('messages-square')}<div><h3>暂无沟通记录</h3><p>新增后将永久保留在本机业务数据库中。</p></div></div>`}`;
  }
  openDrawer({title:s.company,eyebrow:`供应商 / ${s.id}`,body:`${tabBar}<div class="spread" style="margin-bottom:14px"><span class="badge blue">${escapeHTML(s.source)}</span><div class="inline-actions"><button class="button small" data-action="edit-supplier" data-id="${escapeAttr(s.id)}">${icon('pencil')}编辑</button><button class="button danger small" data-action="delete-supplier" data-id="${escapeAttr(s.id)}">${icon('trash-2')}删除</button></div></div>${content}`});
}

async function deleteSupplier(id) { if(!window.confirm('确定归档该供应商吗？'))return; try { await apiFetch(`/api/v1/suppliers/${encodeURIComponent(id)}`,{method:'DELETE'}); removeRecord(suppliers,id); closeDrawer(); renderPage(); toast('供应商已归档','供应商记录已写入本地数据库。'); } catch(error) { toast('归档失败',error.message,'warning'); } }

function renderDatabase() {
  const categoryIcons = {合同:'file-signature',报价单:'file-chart-column',产品手册:'book-open',法规:'scale',产品资料:'boxes',会议记录:'notebook-tabs',客户资料:'contact',图片:'images',其它:'folder','待分类':'folder-search'};
  const categoryCounts = files.reduce((result,file)=>{result[file.category]=(result[file.category]||0)+1;return result;},{});
  const categories = Object.entries(categoryCounts).sort(([left],[right])=>left.localeCompare(right,'zh-CN')).map(([name,count])=>[name,count,categoryIcons[name]||'folder']);
  const fileQuery = state.fileSearch.trim().toLowerCase();
  const visibleFiles = files.filter(f => !fileQuery || Object.values(f).join(' ').toLowerCase().includes(fileQuery));
  const totalBytes = files.reduce((sum,file)=>sum+Number(file.bytes||0),0);
  const indexedCount = files.filter(file=>file.status==='Indexed').length;
  const reviewCount = files.filter(file=>!['Indexed'].includes(file.status)).length;
  return `<div class="page-stack">
    <div class="page-intro"><div><h2>📚 私有数据库</h2><p>出厂通用资料与客户私有数据分区存储，客户数据仅保存在本机。</p></div><div class="toolbar"><button class="button" data-action="agent-backup">${icon('archive')}备份智能体数据</button><button class="button primary" data-action="upload-file">${icon('upload')}上传文件</button></div></div>
    <section class="metric-grid" style="grid-template-columns:repeat(4,1fr)">${[['文件总数',String(files.length),'files'],['已建立索引',String(indexedCount),'database-zap'],['待处理/确认',String(reviewCount),'circle-help'],['本地占用',formatBytes(totalBytes),'hard-drive']].map(([l,v,i])=>`<div class="metric-button"><span class="metric-icon">${icon(i)}</span><span><strong class="metric-number">${v}</strong><span class="metric-label">${l}</span></span></div>`).join('')}</section>
    <div class="section-head"><div><h3>数据分类</h3><p>一个文件可以属于多个标签，分类用于主归档。</p></div><button class="button ghost small" data-action="tag-manage">${icon('tags')}标签管理</button></div>
    <section class="category-grid">${categories.map(([n,c,i])=>`<button class="category-card" data-action="open-category" data-category="${n}"><span class="category-icon">${icon(i)}</span><strong>${n}</strong><span>${c} 个文件</span></button>`).join('')}</section>
    <section class="panel"><header class="panel-head"><div><h3>最近文件</h3><p>展示解析、分类和索引结果</p></div><label class="field-search" style="height:32px">${icon('search')}<input id="fileSearch" value="${escapeAttr(state.fileSearch)}" placeholder="搜索文件或标签"></label></header><div class="data-wrap" style="border:0;border-radius:0"><table class="data-table"><thead><tr><th>文件名</th><th>主分类</th><th>标签</th><th>来源</th><th>大小</th><th>索引状态</th><th>更新时间</th><th>操作</th></tr></thead><tbody>${visibleFiles.map(f=>`<tr><td><button class="link-button" data-action="file-preview" data-id="${escapeAttr(f.id)}">${escapeHTML(f.name)}</button></td><td>${escapeHTML(f.category)}</td><td>${(f.tags||[]).map(t=>`<span class="badge neutral">${escapeHTML(t)}</span>`).join(' ')}</td><td>${escapeHTML(f.source)}</td><td>${escapeHTML(f.size)}</td><td>${badge(f.status)}</td><td>${escapeHTML(f.updated)}</td><td><span class="table-actions"><button class="table-icon" data-action="file-preview" data-id="${escapeAttr(f.id)}" title="预览">${icon('eye')}</button><button class="table-icon" data-action="file-edit" data-id="${escapeAttr(f.id)}" title="编辑">${icon('pencil')}</button><button class="table-icon" data-action="file-more" data-id="${escapeAttr(f.id)}" title="更多">${icon('ellipsis')}</button></span></td></tr>`).join('') || `<tr><td colspan="8"><div class="empty-state"><p>未找到匹配文件</p></div></td></tr>`}</tbody></table></div></section>
  </div>`;
}

function renderNews() {
  const availableNews = visibleNewsItems();
  const filteredNews = state.newsCategory === '全部' ? availableNews : availableNews.filter(item => newsItemMatchesFilter(item, state.newsCategory));
  const configuredNews = filteredNews.slice(0, state.newsShowLimit);
  const list = state.newsExpanded ? configuredNews : configuredNews.slice(0,3);
  const latest = filteredNews[0] || availableNews[0] || {};
  return `<div class="page-stack">
    <div class="page-intro"><div><h2>📰 新闻设置</h2><p>由独立推荐智能体按新闻设置采集、去重和排序。</p></div><div class="toolbar"><button class="button" data-action="news-sources">${icon('settings-2')}新闻设置</button>${refreshButton('refresh-news',state.newsRefreshLoading?text('更新中','Updating'):text('更新新闻','Refresh news'),{busy:state.newsRefreshLoading,disabled:state.newsRefreshLoading})}</div></div>
    <div class="filter-row news-category-tabs">${['全部','欧洲市场','法规','智能骑行','渠道','产品'].map(v=>`<button class="filter-chip ${state.newsCategory===v?'active':''}" data-action="news-filter" data-category="${v}">${v}</button>`).join('')}</div>
    <section class="panel"><header class="panel-head"><div><h3>最新资讯</h3><p>本地已缓存，可离线查看已获取内容；单次获取 ${state.newsFetchLimit} 条，展开后按页面上限展示</p></div><span class="meta">更新于 ${escapeHTML(overviewTime(latest.updatedAt || latest.time))} · 获取 ${state.newsFetchLimit} 条 · 展示上限 ${state.newsShowLimit}</span></header><div class="news-list ${state.newsExpanded && state.newsShowLimit > 20 ? 'news-list-scroll' : ''}">${list.map(n=>`<button class="news-list-item" data-action="news-detail" data-title="${escapeAttr(n.title)}"><span class="badge neutral">${escapeHTML(n.category || '行业资讯')}</span><h3>${escapeHTML(cleanVisibleText(n.title))}</h3><p>${escapeHTML(newsPreview(n, 180))}</p><div class="source-line"><span class="mini-source">${escapeHTML(n.source)}</span><span class="mini-source">${escapeHTML(overviewTime(n.updatedAt || n.time))}</span><span class="mini-source">相关度 ${escapeHTML(n.relevance)}</span></div></button>`).join('') || `<div class="empty-state"><p>当前分类暂无资讯</p></div>`}</div><div class="panel-body" style="text-align:center"><button class="button ghost small" data-action="toggle-news">${icon(state.newsExpanded?'chevron-up':'chevron-down')}${state.newsExpanded?'收起':'更多'}</button></div></section>
  </div>`;
}

function openNewsSettings() {
  const frequencies = ['1小时','2小时','3小时','6小时','8小时','12小时','24小时'];
  const categories = newsMediaCategories();
  const filters = state.newsMediaFilterCategories.length ? state.newsMediaFilterCategories : categories.map(item=>item.key);
  const visibleMedia = state.newsMediaCatalog.filter(item=>!filters.length || filters.includes(item.categoryKey || item.category));
  const selectedCount = state.newsMediaIDs.length;
  const catalogBlock = state.newsMediaCatalog.length
    ? `<div class="form-section full"><h3>媒体来源</h3><p>从客户提供的自行车媒体联系表生成，可多选；类型类别会作为媒体描述展示。</p></div><div class="form-field full"><label>类别筛选</label><div class="filter-row media-filter-row">${categories.map(item=>`<label class="filter-chip ${filters.includes(item.key)?'active':''}"><input type="checkbox" data-news-media-category-filter="${escapeAttr(item.key)}" ${filters.includes(item.key)?'checked':''}>${escapeHTML(newsMediaCategoryLabel(item))}</label>`).join('')}</div><small>用于筛选下面的媒体列表，不等同于最终选中。</small></div><div class="form-field full"><div class="spread"><label>媒体名称多选 <span class="required">*</span></label><small>已选 ${selectedCount} 个 · 当前显示 ${visibleMedia.length} 个</small></div><div class="media-source-list">${visibleMedia.map(item=>`<label class="media-source-option ${state.newsMediaIDs.includes(item.id)?'active':''}"><input type="checkbox" data-news-media-id="${escapeAttr(item.id)}" ${state.newsMediaIDs.includes(item.id)?'checked':''}><span><strong>${escapeHTML(newsMediaName(item))}</strong><small>${escapeHTML(newsMediaDescription(item))}</small></span></label>`).join('')}</div></div>`
    : `<div class="form-field full"><div class="display-rule-note">${icon('triangle-alert')}<span><strong>媒体来源表暂未加载</strong><small>仍可通过自定义来源手动填写来源名称或 URL。</small></span></div></div>`;
  openModal({title:'新闻设置',eyebrow:'行业新闻 / 新闻设置',body:`<div class="form-grid"><div class="form-field full"><label>关注国家 <span class="required">*</span></label><input class="input" id="newsCountries" value="${escapeAttr(state.newsCountries)}"><small>多个国家使用顿号或逗号分隔，最多 200 个字符。</small></div><div class="form-field full"><label>关注主题 <span class="required">*</span></label><input class="input" id="newsTopics" value="${escapeAttr(state.newsTopics)}"><small>多个主题使用顿号或逗号分隔，最多 200 个字符。</small></div><div class="form-field"><label>每次获取数量 <span class="required">*</span></label><input class="input" id="newsFetchLimit" type="number" min="1" max="100" step="1" inputmode="numeric" value="${state.newsFetchLimit}"><small>必须是 1-100 的整数。这里控制新闻 Agent 每次拉取多少条。</small></div><div class="form-field"><label>每次展示数量 <span class="required">*</span></label><input class="input" id="newsShowLimit" type="number" min="1" max="100" step="1" inputmode="numeric" value="${state.newsShowLimit}"><small>必须是 1-100 的整数。这里控制页面最多展示多少条。</small></div>${selectField('获取频率',frequencies,false,'newsFrequency',state.newsFrequency)}${catalogBlock}<div class="form-field full"><label>自定义来源</label><textarea class="textarea" id="newsCustomSources" placeholder="每行一个补充来源，可填写媒体名或 URL">${escapeHTML(state.newsCustomSources)}</textarea><small>用于补充媒体表之外的来源；每行最多 200 个字符，总长度最多 1,000 个字符。</small></div><div class="form-field full"><div class="display-rule-note">${icon('layout-list')}<span><strong>展示规则</strong><small>获取数量决定新闻 Agent 每次拉取多少新闻，展示数量决定页面最多显示多少条；超过 20 条时列表内部滚动。</small></span></div></div></div>`,footer:formFooter('保存设置','save-news-settings')});
}

function newsMediaCategories() {
  const map = new Map();
  state.newsMediaCatalog.forEach(item => {
    const key = item.categoryKey || item.category || '其它';
    if (!map.has(key)) map.set(key, { key, category: item.category || key, categoryEn: item.categoryEn || key });
  });
  return [...map.values()].sort((a,b)=>newsMediaCategoryLabel(a).localeCompare(newsMediaCategoryLabel(b),'zh-CN'));
}

function newsMediaCategoryLabel(item) {
  return state.lang === 'en' ? (item.categoryEn || item.category || item.key) : (item.category || item.key);
}

function newsMediaName(item) {
  return state.lang === 'en' ? (item.nameEn || item.nameZh || item.id) : (item.nameZh || item.nameEn || item.id);
}

function newsMediaDescription(item) {
  const category = state.lang === 'en' ? (item.categoryEn || item.category) : (item.category || item.categoryEn);
  const type = state.lang === 'en' ? (item.typeEn || item.type) : (item.type || item.typeEn);
  return [category, type, item.countryRegion, item.traffic].filter(Boolean).join(' · ');
}

function selectedNewsMediaSources() {
  return state.newsMediaCatalog.filter(item=>state.newsMediaIDs.includes(item.id));
}

function buildNewsSourcesText() {
  const mediaLines = selectedNewsMediaSources().map(item => {
    const name = `${newsMediaName(item)}${item.nameEn && item.nameZh && state.lang !== 'en' ? ` / ${item.nameEn}` : ''}`;
    const url = item.newsUrl || item.homeUrl || item.reviewUrl || item.youtube || '';
    const desc = newsMediaDescription(item);
    return [name, desc, url].filter(Boolean).join(' | ');
  });
  const customLines = state.newsCustomSources.split(/\r?\n/).map(line=>line.trim()).filter(Boolean);
  return [...mediaLines, ...customLines].join('\n');
}

function openRecommendationSettings() {
  const frequencies = ['1小时','2小时','3小时','6小时','8小时','12小时','24小时'];
  openModal({
    title: '推荐设置',
    eyebrow: '概览 / 为你推荐',
    body: `<div class="form-grid">
      <div class="form-field full"><label class="toggle-field"><input id="recommendationEnabled" type="checkbox" ${state.subscription ? 'checked' : ''}><span>启用为你推荐自动更新</span></label><small>关闭后不再按频率生成推荐，已缓存的有效推荐仍可查看。</small></div>
      <div class="form-field full"><label>关注国家 <span class="required">*</span></label><input class="input" id="recommendCountries" value="${escapeAttr(state.newsCountries)}"><small>推荐 Agent 会基于这些国家筛选市场、渠道和客户相关信息。</small></div>
      <div class="form-field full"><label>关注主题 <span class="required">*</span></label><input class="input" id="recommendTopics" value="${escapeAttr(state.newsTopics)}"><small>多个主题使用顿号或逗号分隔，最多 200 个字符。</small></div>
      <div class="form-field"><label>每次查询数量 <span class="required">*</span></label><input class="input" id="recommendShowLimit" type="number" min="1" max="20" step="1" inputmode="numeric" value="${state.recommendationShowLimit}"><small>默认 5 条，最多 20 条。</small></div>
      ${selectField('更新频率', frequencies, false, 'recommendFrequency', state.newsFrequency)}
      <div class="form-field full"><div class="display-rule-note">${icon('sparkles')}<span><strong>推荐内容范围</strong><small>推荐由 OpenClaw 推荐 Agent 根据关注国家、关注主题和本机业务数据生成；可展示内容包括市场机会、法规提醒、展会情报、客户线索和产品趋势。没有可靠结果时不会把提示语当成推荐。</small></span></div></div>
    </div>`,
    footer: formFooter('保存推荐设置', 'save-recommendation-settings'),
  });
}

async function saveRecommendationSettings() {
  const saveButton = document.querySelector('[data-action="save-recommendation-settings"]');
  const countries = document.getElementById('recommendCountries');
  const topics = document.getElementById('recommendTopics');
  const limitInput = document.getElementById('recommendShowLimit');
  const frequency = document.getElementById('recommendFrequency');
  [countries, topics, limitInput, frequency].forEach(input => input?.setCustomValidity(''));
  const countriesValue = countries?.value.trim() || '';
  const topicsValue = topics?.value.trim() || '';
  const limitText = limitInput?.value.trim() || '';
  const limit = Number(limitText);
  const allowedFrequencies = ['1小时','2小时','3小时','6小时','8小时','12小时','24小时'];
  if (!countriesValue) return invalidNewsField(countries, '请填写至少一个关注国家。');
  if (countriesValue.length > 200) return invalidNewsField(countries, '关注国家最多 200 个字符。');
  if (!topicsValue) return invalidNewsField(topics, '请填写至少一个关注主题。');
  if (topicsValue.length > 200) return invalidNewsField(topics, '关注主题最多 200 个字符。');
  if (!/^\d+$/.test(limitText) || !Number.isInteger(limit) || limit < 1 || limit > 20) return invalidNewsField(limitInput, '为你推荐每次查询数量必须是 1-20 的整数。');
  if (!allowedFrequencies.includes(frequency?.value || '')) return invalidNewsField(frequency, '请选择允许的更新频率。');
  state.subscription = Boolean(document.getElementById('recommendationEnabled')?.checked);
  state.recommendationShowLimit = limit;
  state.newsCountries = countriesValue;
  state.newsTopics = topicsValue;
  state.newsFrequency = frequency.value;
  if (saveButton) {
    saveButton.disabled = true;
    saveButton.innerHTML = `${icon('loader-circle')}保存中`;
    applyIcons();
  }
  try {
    const response = await savePreferences();
    closeModal();
    renderPage();
    toast('推荐设置已保存', `为你推荐已${state.subscription ? '启用' : '暂停'}，每 ${state.newsFrequency} 更新一次。`);
    if (response?.automationMessage) toast('自动任务同步', response.automationMessage, response.automationSynced === false ? 'warning' : 'success');
  } catch (error) {
    if (saveButton) {
      saveButton.disabled = false;
      saveButton.innerHTML = `${icon('save')}保存推荐设置`;
      applyIcons();
    }
    toast('推荐设置保存失败', error.message, 'warning');
  }
}

function invalidNewsField(input, message) {
  input?.setCustomValidity(message);
  input?.reportValidity();
  input?.focus();
  toast('无法保存新闻设置',message,'warning');
}

async function saveNewsSettings() {
  const saveButton = document.querySelector('[data-action="save-news-settings"]');
  const countries = document.getElementById('newsCountries');
  const topics = document.getElementById('newsTopics');
  const fetchLimitInput = document.getElementById('newsFetchLimit');
  const limitInput = document.getElementById('newsShowLimit');
  const frequency = document.getElementById('newsFrequency');
  const customSourcesInput = document.getElementById('newsCustomSources');
  [countries,topics,fetchLimitInput,limitInput,frequency,customSourcesInput].forEach(input=>input?.setCustomValidity(''));
  const countriesValue = countries?.value.trim() || '';
  const topicsValue = topics?.value.trim() || '';
  const fetchLimitText = fetchLimitInput?.value.trim() || '';
  const fetchLimit = Number(fetchLimitText);
  const customSourcesValue = customSourcesInput?.value.trim() || '';
  const limitText = limitInput?.value.trim() || '';
  const limit = Number(limitText);
  const allowedFrequencies = ['1小时','2小时','3小时','6小时','8小时','12小时','24小时'];
  if (!countriesValue) return invalidNewsField(countries,'请填写至少一个关注国家。');
  if (countriesValue.length > 200) return invalidNewsField(countries,'关注国家最多 200 个字符。');
  if (!topicsValue) return invalidNewsField(topics,'请填写至少一个关注主题。');
  if (topicsValue.length > 200) return invalidNewsField(topics,'关注主题最多 200 个字符。');
  if (!/^\d+$/.test(fetchLimitText) || !Number.isInteger(fetchLimit) || fetchLimit < 1 || fetchLimit > 100) return invalidNewsField(fetchLimitInput,'每次获取数量必须是 1-100 的整数。');
  if (!/^\d+$/.test(limitText) || !Number.isInteger(limit) || limit < 1 || limit > 100) return invalidNewsField(limitInput,'每次展示数量必须是 1-100 的整数。');
  if (!allowedFrequencies.includes(frequency?.value || '')) return invalidNewsField(frequency,'请选择允许的获取频率。');
  if (!state.newsMediaIDs.length && !customSourcesValue) return invalidNewsField(customSourcesInput,'请至少选择一个媒体来源，或填写一个自定义来源。');
  if (customSourcesValue.length > 1000) return invalidNewsField(customSourcesInput,'自定义来源最多 1,000 个字符。');
  if (customSourcesValue.split(/\r?\n/).some(line=>line.length > 200)) return invalidNewsField(customSourcesInput,'自定义来源每行最多 200 个字符。');
  state.newsCountries = countriesValue;
  state.newsTopics = topicsValue;
  state.newsFetchLimit = fetchLimit;
  state.newsShowLimit = limit;
  state.newsFrequency = frequency.value;
  state.newsCustomSources = customSourcesValue;
  state.newsMediaCategories = [...new Set(selectedNewsMediaSources().map(item=>item.categoryKey || item.category).filter(Boolean))];
  state.newsSources = buildNewsSourcesText();
  if (saveButton) {
    saveButton.disabled = true;
    saveButton.innerHTML = `${icon('loader-circle')}保存中`;
    applyIcons();
  }
  try {
    const response = await savePreferences();
    localStorage.setItem('sta100-news-settings', JSON.stringify({countries:state.newsCountries, topics:state.newsTopics, fetchLimit:state.newsFetchLimit, showLimit:state.newsShowLimit, frequency:state.newsFrequency, sources:state.newsSources, mediaIds:state.newsMediaIDs, mediaCategories:state.newsMediaCategories, customSources:state.newsCustomSources}));
    closeModal(); renderPage(); toast('新闻设置已保存',`每 ${state.newsFrequency} 获取，单次最多展示 ${state.newsShowLimit} 条。`);
    if (response?.automationMessage) toast('自动任务同步', response.automationMessage, response.automationSynced === false ? 'warning' : 'success');
  } catch(error) {
    if (saveButton) {
      saveButton.disabled = false;
      saveButton.innerHTML = `${icon('save')}保存设置`;
      applyIcons();
    }
    toast('新闻设置保存失败',error.message,'warning');
  }
}

function renderSettings() {
  const operation = state.openClawOperationState?.operation;
  const restartBusy = state.openClawRestart?.phase === 'restarting' || operation?.kind === 'gateway-restart';
  const otherOperationBusy = Boolean(operation && operation.kind !== 'gateway-restart');
  const status = state.openClawStatus;
  const restartState = state.openClawRestart || { phase: 'idle', message: '' };
  return `<section class="panel settings-controls-panel">
    <header class="panel-head"><div><h2>${icon('settings-2')}${text('设置','Settings')}</h2><p>${text('管理 OpenClaw 运行操作。','Manage OpenClaw runtime operations.')}</p></div></header>
    <div class="setting-row"><span class="setting-icon">${icon('bot')}</span><div class="setting-copy"><strong>OpenClaw</strong><span>${state.openClawStatusLoading?text('正在读取状态','Loading status'):status?.available?text('运行中','Running'):escapeHTML(status?.error||text('状态未知','Status unknown'))}</span><small class="setting-inline-help">${text('重启会短暂中断聊天与通道连接。','Restart briefly interrupts chat and channel connections.')}</small>${restartState.phase!=='idle'?`<small class="setting-inline-help restart-status ${escapeAttr(restartState.phase)}">${escapeHTML(restartState.message)}</small>`:''}</div><button class="button small warning ${restartBusy?'is-loading':''}" data-action="restart-openclaw" ${restartBusy||otherOperationBusy?'disabled':''}>${icon(restartBusy?'loader-circle':'rotate-cw')}${restartBusy?text('重启中','Restarting'):text('重启 OpenClaw','Restart OpenClaw')}</button></div>
  </section>`;
}

function renderSettingsContent(tab) {
  if (tab) state.settingsTab = tab;
  const backup = () => `<section class="panel"><header class="panel-head"><div><h3>${text('智能体数据备份', 'Agent Backup')}</h3><p>${text('备份智能体初始化配置、技能、会话和用户操作记录。', 'Back up agent bootstrap configuration, skills, sessions and operation records.')}</p></div></header><div class="setting-row"><span class="setting-icon">${icon('folder-cog')}</span><div class="setting-copy"><strong>${text('备份目录', 'Backup location')}</strong><span>${text('当前由设备后端写入本地备份区。', 'The backend writes backups to the local appliance backup area.')}</span></div><button class="button small" data-action="choose-backup">${text('目录说明', 'Details')}</button></div><div class="setting-row"><span class="setting-icon">${icon('archive')}</span><div class="setting-copy"><strong>${text('本次会话最近备份', 'Latest backup in this session')}</strong><span>${state.lastAgentBackup?`${escapeHTML(state.lastAgentBackup.path)} · ${formatBytes(state.lastAgentBackup.bytes)}`:text('尚未执行备份', 'No backup has been created yet')}</span></div><button class="button primary small" data-action="agent-backup">${text('立即备份', 'Back up now')}</button></div></section>`;
  const upgrade = () => {
    const health = state.systemHealth;
    const version = health?.build?.version || text('读取中', 'Loading');
    const architecture = health?.runtime?.archLabel || text('读取中', 'Loading');
    return `<section class="panel"><header class="panel-head"><div><h3>${text('升级', 'Upgrade')}</h3><p>${text('支持手动导入离线升级包，不启用在线热升级。', 'Supports manual offline upgrade packages; online hot upgrades are disabled.')}</p></div><span class="badge neutral">${text('离线升级', 'Offline')}</span></header><div class="setting-row"><span class="setting-icon">${icon('package-check')}</span><div class="setting-copy"><strong>${text('当前版本', 'Current version')}</strong><span>${escapeHTML(version)} · ${escapeHTML(architecture)}</span></div><span class="setting-value">${text('运行正常', 'Running')}</span></div><div class="setting-row"><span class="setting-icon">${icon('upload')}</span><div class="setting-copy"><strong>${text('导入离线升级包', 'Import offline package')}</strong><span>${text('选择本机 .zip 包，校验通过并确认后安装。', 'Choose a local .zip package, verify it, then confirm installation.')}</span></div><button class="button primary small" data-action="offline-upgrade">${icon('upload')}${text('选择升级包', 'Choose package')}</button></div></section>`;
  };
  switch (state.settingsTab) {
    case 'channels': return renderChannelSettings();
    case 'email': return renderEmailSettings();
    case 'system': return renderSystemSettings();
    case 'settings': return renderSettings();
    case 'upgrade': return upgrade();
    case 'backup': return backup();
    case 'model':
    default: return renderModelSettings();
  }
}

function renderChannelSettings() {
  const channels = state.openClawChannels || [];
  if (state.openClawChannelsLoading && !channels.length) return `<section class="panel"><div class="empty-state">${icon('loader-circle')}<div><h3>${text('正在读取 OpenClaw 通道目录', 'Loading OpenClaw channel catalog')}</h3><p>${text('读取当前固定版本支持的聊天通道和账号状态。', 'Reading supported chat channels and account status from the pinned OpenClaw version.')}</p></div></div></section>`;
  if (state.openClawChannelsError && !channels.length) return `<section class="panel"><header class="panel-head"><div><h3>💬 ${text('通道绑定', 'Channel Binding')}</h3><p>${text('OpenClaw 通道目录未能加载。', 'OpenClaw channel catalog could not be loaded.')}</p></div>${refreshButton('refresh-openclaw-channels', text('重试读取通道', 'Retry channels'))}</header><div class="model-warning error"><span>${icon('triangle-alert')} ${text('通道读取失败', 'Channel load failed')}：${escapeHTML(state.openClawChannelsError)}</span></div><div class="empty-state"><p>${text('请重试；如果仍失败，请检查 OpenClaw CLI 和服务状态。', 'Retry; if it still fails, check OpenClaw CLI and service status.')}</p></div></section>`;
  const { visibleChannels } = channelSearchResults();
  return `<section class="panel"><header class="panel-head"><div><h3>💬 ${text('通道绑定', 'Channel Binding')}</h3></div><div class="inline-actions">${refreshButton('refresh-openclaw-channels',text('刷新通道','Refresh channels'))}</div></header><div class="model-warning model-warning-inline"><span>${icon('info')}</span><span>${text('若需要更多的通道绑定，请进入 OpenClaw 界面进行通道下载和绑定。', 'For additional channels, open the OpenClaw interface to download and bind them.')}</span></div><div class="settings-filter-row"><label class="field-search">${icon('search')}<input id="channelSearch" value="${escapeAttr(state.channelSearch)}" placeholder="${text('搜索通道', 'Search channels')}"></label><span id="channelSearchResultCount" class="result-count">${channelSearchResultCount(visibleChannels.length, channels.length)}</span></div><div id="channelSearchResults" class="settings-subsection">${renderChannelSearchRows(visibleChannels)}</div></section>`;
}

function channelSearchResults() {
  const channels = state.openClawChannels || [];
  const query = normalizeSearch(state.channelSearch);
  const orderedChannels = [...channels].sort(compareChannelDisplayOrder);
  return { channels, visibleChannels: query ? orderedChannels.filter(channel=>channelSearchText(channel).includes(query)) : orderedChannels };
}

function channelSearchResultCount(visibleCount, totalCount) {
  return text(`当前显示 ${visibleCount}/${totalCount} 个通道`, `Showing ${visibleCount}/${totalCount} channels`);
}

function renderChannelSearchRows(channels) {
  return channels.map(renderChannelSettingRow).join('') || `<div class="empty-state"><p>${text('暂无可用通道', 'No channels available')}</p></div>`;
}

function refreshChannelSearchResults() {
  const { channels, visibleChannels } = channelSearchResults();
  const count = document.getElementById('channelSearchResultCount');
  const rows = document.getElementById('channelSearchResults');
  if (!count || !rows) return;
  count.textContent = channelSearchResultCount(visibleChannels.length, channels.length);
  rows.innerHTML = renderChannelSearchRows(visibleChannels);
  applyIcons();
}

function renderChannelAccountRow(channel) {
  const accountCount = Number(channel.accountCount || 0);
  const accounts = Array.isArray(channel.accounts) && channel.accounts.length ? channel.accounts : [channel.account || 'default'];
  const stateLabel = channel.enabled ? text('已启用', 'Enabled') : text('已停用', 'Disabled');
  return `<div class="setting-row channel-setting-row"><span class="setting-icon">${icon('message-circle')}</span><div class="setting-copy"><strong>${escapeHTML(localizedChannelName(channel))} <small class="secondary-text">${escapeHTML(channel.id)}</small></strong><span>${escapeHTML(channel.description || text('OpenClaw 聊天通道', 'OpenClaw chat channel'))} · ${escapeHTML(stateLabel)} · ${text('已绑定账号', 'Bound accounts')} ${accountCount}</span><div class="channel-account-meta">${accounts.map(account=>`<span class="badge neutral">${escapeHTML(account)}</span>`).join('')}</div></div><div class="inline-actions compact-actions"><button class="button small ${channel.enabled ? 'danger' : 'primary'}" data-action="toggle-channel-enabled" data-channel="${escapeAttr(channel.id)}">${icon(channel.enabled ? 'power-off' : 'power')}${channel.enabled ? text('停用', 'Disable') : text('启用', 'Enable')}</button><button class="button primary small" data-action="open-channel-binding" data-channel="${escapeAttr(channel.id)}">${icon('link')}${text('测试连接', 'Test connection')}</button><button class="table-icon" data-action="delete-channel-binding" data-channel="${escapeAttr(channel.id)}" data-account="${escapeAttr(accounts[0] || 'default')}" title="${text('删除', 'Delete')}" aria-label="${text('删除', 'Delete')}">${icon('trash-2')}</button></div></div>`;
}

function skillInventoryItems() {
  const raw = state.openClawSkills?.skills;
  if (Array.isArray(raw)) return raw;
  if (Array.isArray(raw?.skills)) return raw.skills;
  if (Array.isArray(raw?.items)) return raw.items;
  if (Array.isArray(raw?.installed)) return raw.installed;
  if (raw && typeof raw === 'object') {
    for (const key of ['local','global','available']) {
      if (Array.isArray(raw[key])) return raw[key];
    }
  }
  return [];
}

function renderSkillsPage() {
  const skills = skillInventoryItems();
  const loading = state.openClawSkillsLoading;
  const rows = skills.length ? skills.map(s=>`<div class="setting-row"><span class="setting-icon">${icon('sparkles')}</span><div class="setting-copy"><strong>${escapeHTML(s.name||s.id||s.package||'Skill')}</strong><span>${escapeHTML(s.description||s.source||s.version||'')}</span></div><span class="badge green">${text('已安装', 'Installed')}</span></div>`).join('')
    : `<div class="empty-state"><p>${loading ? text('正在读取 OpenClaw Skill 列表...', 'Loading OpenClaw skills...') : state.openClawSkillsError ? escapeHTML(state.openClawSkillsError) : text('点击读取 OpenClaw Skill 列表。', 'Click refresh to read the real OpenClaw skill list.')}</p></div>`;
  return `<section class="panel skill-panel"><header class="panel-head"><div><h3>✨ ${text('Skill 技能', 'Skills')}</h3><p>${text('可选配置向导：从 OpenClaw 6.8 技能目录读取列表，并通过 OpenClaw 安装技能。', 'Optional setup wizard: reads skills from OpenClaw 6.8 and installs skills through OpenClaw.')}</p></div><div class="inline-actions">${refreshButton('refresh-openclaw-skills',text('读取列表','Refresh skills'))}<button class="button primary small" data-action="install-openclaw-skill">${icon('download')}${text('安装 Skill', 'Install Skill')}</button></div></header>${rows}</section>`;
}

function renderMemoryPage() {
  const memory = state.openClawMemory || {};
  const defaultEnabled = memory.defaultMemoryEnabled !== false;
  const pluginInstalled = Boolean(memory.memoryPluginInstalled);
  const statusText = state.openClawMemoryLoading ? text('正在读取记忆状态', 'Loading memory status')
    : state.openClawMemoryError || (pluginInstalled ? text('已安装记忆插件，默认记忆已关闭。', 'Memory plugin installed; built-in memory is disabled.') : defaultEnabled ? text('当前使用 OpenClaw 默认记忆。', 'Currently using OpenClaw built-in memory.') : text('默认记忆已关闭，尚未检测到记忆插件。', 'Built-in memory is disabled and no memory plugin was detected.'));
  return `<section class="panel memory-panel"><header class="panel-head"><div><span class="eyebrow">OPENCLAW / MEMORY</span><h3>🗃️ ${text('记忆管理', 'Memory Management')}</h3><p>${text('选择默认记忆或记忆插件。安装插件后 OpenClaw 会自动关闭默认记忆，两个实现不会同时运行。', 'Choose built-in memory or a memory plugin. Installing a plugin automatically disables built-in memory; the two do not run together.')}</p></div><div class="inline-actions"><button class="button primary small" data-action="install-memory-plugin">${icon('download')}${text('安装记忆插件', 'Install memory plugin')}</button></div></header><div class="setting-row"><span class="setting-icon memory-icon">${icon('database-zap')}</span><div class="setting-copy"><strong>${text('当前记忆模式', 'Current memory mode')}</strong><span>${escapeHTML(statusText)}</span></div><span class="badge ${pluginInstalled ? 'green' : defaultEnabled ? 'blue' : 'amber'}">${pluginInstalled ? text('插件记忆', 'Plugin') : defaultEnabled ? text('默认记忆', 'Built-in') : text('待配置', 'Review')}</span></div><div class="memory-choice-grid"><article><span class="setting-icon">${icon('brain')}</span><div><strong>${text('默认记忆', 'Built-in memory')}</strong><p>${text('开箱即用、无需安装，兼容性最好，适合希望快速开始且不需要外部知识库的场景。扩展能力和检索策略由 OpenClaw 默认实现决定。', 'Ready to use with the highest compatibility. Best for a quick start without an external knowledge base. Retrieval and extension behavior follow OpenClaw defaults.')}</p></div></article><article><span class="setting-icon">${icon('blocks')}</span><div><strong>${text('记忆插件', 'Memory plugin')}</strong><p>${text('适合需要特定检索、向量库或团队既有记忆方案的场景。安装前应确认插件来源、数据存储位置和维护方；安装后会替换默认记忆。', 'Best when a specific retrieval method, vector store, or existing team memory solution is needed. Confirm source, data location, and maintenance before install; it replaces built-in memory.')}</p></div></article></div></section>`;
}

function renderEmailSettings() {
  const diag = state.emailDiagnostics || {};
  return `<section class="panel email-panel"><header class="panel-head"><div><h3>${icon('mail')}${text('邮箱智能体','Email Agent')}</h3><p>${text(`已配置 ${diag.mailAccounts || 0} 个账号；凭据请通过邮箱智能体的独立安全弹窗保存。`,` ${diag.mailAccounts || 0} account(s) configured; save credentials through the Email Agent secure dialog.`)}</p>${!state.modelConfigured?`<small class="model-inline-hint">${text('请先配置并测试可用模型，再打开邮箱智能体。','Configure and test an available model before opening Email Agent.')}</small>`:''}</div><button class="button primary small" data-action="open-mail-agent">${icon('message-circle')}${text('打开邮箱智能体','Open Email Agent')}</button></header></section>`;
}

function mailboxAccounts() {
  return Array.isArray(state.mailAccounts) ? state.mailAccounts : [];
}

function maybeOpenMailboxDeepLink() {
  if (state.mailboxDeepLinkHandled || state.emailDiagnosticsLoading) return;
  const params = new URLSearchParams(location.search);
  if (params.get('authorize') !== '1' || !params.get('mailbox')) return;
  state.mailboxDeepLinkHandled = true;
  const url = new URL(location.href);
  url.searchParams.delete('authorize');
  url.searchParams.delete('mailbox');
  history.replaceState(null, '', `${url.pathname}${url.search}${url.hash}`);
  toast(text('邮箱账号来源已更新', 'Mailbox source updated'), text('请在邮箱智能体聊天中确认账号并完成配置。', 'Confirm the Email Agent account and complete setup in chat.'), 'info');
}

async function loadMailApp() {
  if (state.mailAppLoading) return;
  state.mailAppLoading = true; state.mailAppError = '';
  if (state.page === 'apps') renderPage();
  try {
    const [app, accountData, providerData] = await Promise.all([
      apiFetch('/api/v1/apps/mail'),
      apiFetch('/api/v1/mail-agent/accounts'),
      apiFetch('/api/v1/mail-agent/providers'),
    ]);
    state.mailApp = app;
    state.mailAccounts = accountData.accounts || [];
    state.mailProviders = providerData.providers || [];
  }
  catch (e) { state.mailAppError = e.message || 'Failed to load application status'; }
  finally { state.mailAppLoading = false; if (state.page === 'apps') renderPage(); }
}
function renderAppsPage() {
  const a = state.mailApp || {};
  // `openClawModels` is populated asynchronously after a browser refresh.
  // Until that check is complete, this is unknown rather than "not configured".
  const modelStatusLoading = state.openClawModelsLoading || !state.openClawModels;
  const status = state.mailAppLoading ? text('正在读取状态','Loading status') : state.mailAppError || (modelStatusLoading ? text('正在检查模型状态','Checking model status') : state.modelConfigured ? text('可用','Ready') : text('请先配置模型','Model required'));
  const refreshing=Boolean(state.mailAppLoading);
  return `<section class="panel application-list-panel"><header class="panel-head"><div><h2>${text('应用','Application')}</h2><p>${text('使用 A100 内置智能体处理本地邮箱。','Use the built-in A100 agent to work with local mail accounts.')}</p></div>${refreshButton('refresh-mail-app',refreshing?text('刷新中','Refreshing'):text('刷新','Refresh'),{busy:refreshing,disabled:refreshing})}</header>
  <article class="app-card setting-row"><span class="setting-icon application-icon">${icon('mail')}</span><div class="setting-copy"><div class="application-title-line"><strong>${text('邮箱智能体','Email Agent')}</strong><span class="badge ${modelStatusLoading ? 'blue' : state.modelConfigured ? 'green' : 'amber'}">${escapeHTML(status)}</span></div><span>${text('通过邮箱智能体查看、搜索、总结和发送多账号邮件。','Use Email Agent to read, search, summarize, and send mail across accounts.')}</span><small>${text(`已配置 ${state.mailAccounts.length} 个邮箱账号`,`${state.mailAccounts.length} mail account(s) configured`)}</small><small id="mailAgentModelHint" class="model-inline-hint" ${state.modelConfigured?'hidden':''}>${text('请先配置并测试可用模型，然后即可使用邮箱智能体。','Configure and test an available model before using Email Agent.')}</small></div><div class="inline-actions application-list-actions"><button class="button" data-action="manage-mail-accounts">${icon('settings-2')}${text('邮箱账号','Mail accounts')}</button><button class="button primary" data-action="open-mail-agent">${icon('message-circle')}${text('打开邮箱智能体','Open Email Agent')}</button></div></article></section>`;
}

function openMailAgent() { if(!state.modelConfigured){const hint=document.getElementById('mailAgentModelHint');if(hint)hint.hidden=false;toast(text('请先配置模型','Configure a model first'),text('邮箱智能体需要可用模型；邮箱账号仍可管理。','Email Agent needs an available model. Mail accounts can still be managed.'),'warning');return}state.activeAgentChatID='mail_reader';openModal({title:text('邮箱智能体','Email Agent'),eyebrow:'',wide:true,dismissOnBackdrop:false,context:{kind:'mail-agent',token:`mail-agent-${Date.now()}-${Math.random().toString(16).slice(2)}`},body:renderMailAgentChatBody(),footer:`<div class="ai-disclaimer">${icon('triangle-alert')}<span>${text('当前应用内容由 AI 生成，请仔细甄别。','Some content in this application is AI-generated. Please review it carefully.')}</span></div>`});wireMailAgentChat();void loadMailAgentHistory();void loadOpenClawOperationState();if(!state.openClawModels&&!state.openClawModelsLoading)void loadOpenClawModels(true).then(refreshMailAgentChat)}

function renderMailAccountRows() {
  if (!state.mailAccounts.length) return `<div class="empty-state compact-empty"><p>${text('尚未配置邮箱账号。可在邮箱智能体聊天中用自然语言开始配置。','No mail account configured. Start setup in the Email Agent chat.')}</p></div>`;
  const statusLabel=value=>({ready:text('可用','Ready'),secret_required:text('需要安全凭据','Secure credential required'),disabled:text('已停用','Disabled')}[value]||value);
  return state.mailAccounts.map(account => {const testing=state.mailAccountTestingID===account.id;return `<div class="setting-row mailbox-account-row"><span class="setting-icon">${icon(account.hasSecret ? 'mail-check' : 'mail-warning')}</span><div class="setting-copy"><strong>${escapeHTML(account.label || account.address)}</strong><span>${escapeHTML(account.address)} · ${escapeHTML(account.provider || 'generic')} · ${escapeHTML(account.imapHost)}:${account.imapPort}</span><span>${escapeHTML(statusLabel(account.status || (account.hasSecret ? 'ready' : 'secret_required')))}</span></div><div class="inline-actions"><button class="button small" data-action="edit-mail-account" data-id="${escapeAttr(account.id)}" ${testing?'disabled':''}>${icon('pencil')}${text('编辑','Edit')}</button><button class="button small" data-action="test-mail-account" data-id="${escapeAttr(account.id)}" ${account.hasSecret&&!testing?'':'disabled'}>${icon(testing?'loader-circle':'plug-zap')}${testing?text('测试中','Testing'):text('测试','Test')}</button><button class="icon-button" title="${text('删除账号','Delete account')}" aria-label="${text('删除账号','Delete account')}" data-action="delete-mail-account" data-id="${escapeAttr(account.id)}" ${testing?'disabled':''}>${icon('trash-2')}</button></div></div>`}).join('');
}

function openMailAccountsModal() {
  openModal({title:text('邮箱智能体账号','Email Agent accounts'),eyebrow:'EMAIL AGENT / ACCOUNTS',wide:true,dismissOnBackdrop:false,body:`<div class="mailbox-security-note">${icon('shield-check')}<div><strong>${text('凭据独立保护','Credentials are isolated')}</strong><p>${text('密码和授权码只进入独立安全存储，不会写入聊天记录、模型上下文或日志。','Passwords and authorization codes use isolated secure storage and never enter chat history, model context, or logs.')}</p></div></div><div class="section-head"><h3>${text('邮箱账号','Mail accounts')}</h3><button class="button primary small" data-action="new-mail-account">${icon('plus')} ${text('新增账号','New account')}</button></div><div class="mail-account-list">${renderMailAccountRows()}</div>`,footer:`<button class="button" data-action="close-modal">${text('关闭','Close')}</button>`});
}

function mailAuthUsesAuthorizationCode(method) {
  const normalized = String(method || '').toLowerCase();
  return normalized === 'authorization-code' || normalized === 'app-password';
}

function renderMailCredentialField(method, draft = {}) {
  const authorizationCode = mailAuthUsesAuthorizationCode(method);
  return `<div id="mailCredentialField">${authorizationCode
    ? secretInputField(text('授权码','Authorization code'),'mailCredentialCode',draft.authorizationCode||'')
    : secretInputField(text('密码','Password'),'mailCredentialPassword',draft.password||'')}</div>`;
}

function refreshMailCredentialField() {
  const method = document.getElementById('mailAuthMethod')?.value || 'password';
  const passwordInput = document.getElementById('mailCredentialPassword');
  const codeInput = document.getElementById('mailCredentialCode');
  if (passwordInput) state.mailCredentialDraft.password = passwordInput.value || '';
  if (codeInput) state.mailCredentialDraft.authorizationCode = codeInput.value || '';
  const target = document.getElementById('mailCredentialField');
  if (target) target.outerHTML = renderMailCredentialField(method, state.mailCredentialDraft);
  applyIcons();
}

async function prepareMailAccountChange(id, action){
  const account=state.mailAccounts.find(item=>item.id===id);if(!account)return;
  try{
    const activity=await apiFetch(`/api/v1/mail-agent/accounts/${encodeURIComponent(id)}/activity`);
    if(activity.active){toast(text('账号仍在使用','Account is in use'),text('该账号存在正在运行的邮件任务。请等待任务完成后再编辑或删除。','A mail task is running for this account. Wait for it to finish before editing or deleting.'),'warning');return}
    const label=account.label||account.address;
    const prompt=action==='delete'?text(`确认删除邮箱账号“${label}”？请确认没有需要保留的邮件任务。`,`Delete “${label}”? Confirm there are no mail tasks that need to be preserved.`):text(`确认编辑邮箱账号“${label}”？请确认没有正在运行或依赖该账号配置的任务。`,`Edit “${label}”? Confirm no task is running or depends on this account configuration.`);
    if(!window.confirm(prompt))return;
    if(action==='edit')openMailAccountForm(account);
    else {await apiFetch(`/api/v1/mail-agent/accounts/${encodeURIComponent(id)}`,{method:'DELETE'});await loadMailApp();openMailAccountsModal();toast(text('账号已删除','Account deleted'),text('邮箱账号及其安全凭据已从本机移除。','The mail account and its secure credential were removed from this device.'),'success')}
  }catch(e){toast(action==='delete'?text('删除失败','Delete failed'):text('无法编辑账号','Unable to edit account'),localizedMailAccountError(e),'warning')}
}

function openMailAccountForm(account = {}, options = {}) {
  if (!options.preserveDraft) {
    state.mailAccountDraft = {...account};
    state.mailCredentialDraft = {password: '', authorizationCode: ''};
  } else {
    account = state.mailAccountDraft || account;
  }
  const providers=state.mailProviders.length?state.mailProviders:[{id:'custom',name:text('自定义邮箱','Custom mail')}];
  const editing=Boolean(account.id), providerLabel=v=>state.lang==='en'?(v.nameEn||v.name):(v.name||v.nameEn);
  const draftCredentialReady = Boolean(state.mailCredentialDraft.password || state.mailCredentialDraft.authorizationCode);
  const existingCredential = Boolean(account.hasSecret);
  const draft=state.mailCredentialDraft||{};
  const credentialNote=existingCredential&&!draftCredentialReady
    ? text('已有凭据已安全保存，不显示原文；凭据留空表示保持不变。','A saved credential is never shown; leave the credential blank to keep it.')
    : text('请填写所选认证方式对应的凭据；凭据不会写入聊天记录、模型上下文或日志。','Enter the credential for the selected authentication method. It never enters chat history, model context, or logs.');
  const authMethod=account.authMethod==='authorization-code'||account.authMethod==='app-password'?'authorization-code':'password';
  const body=`<div class="mail-account-form"><div id="mailAccountTestError" class="mail-account-test-error" role="status" hidden></div><input id="mailAccountId" value="${escapeAttr(account.id || '')}" hidden><section class="mail-account-section"><h3>${text('基础信息','Basic information')}</h3><div class="mail-account-grid mail-account-basic-grid">${inputField(text('账号名称','Account label'),account.label||'',true,false,'text','mailLabel')}${emailInputField(text('邮箱地址','Email address'),account.address||'',true,'mailAddress')}${inputField(text('用户名','Username'),account.username||account.address||'',true,false,'text','mailUsername')}${selectField(text('服务商','Provider'),providers.map(v=>({value:v.id,label:providerLabel(v)})),false,'mailProvider',account.provider||'custom')}</div></section><section class="mail-account-section"><h3>${text('接收邮件（IMAP）','Incoming mail (IMAP)')}</h3><div class="mail-account-grid mail-account-endpoint-grid">${inputField(text('IMAP 主机','IMAP host'),account.imapHost||'',true,false,'text','mailIMAPHost')}${portInputField(text('端口','Port'),String(account.imapPort||993),true,'mailIMAPPort')}${selectField(text('安全方式','Security'),[{value:'tls',label:'TLS'},{value:'starttls',label:'STARTTLS'},{value:'none',label:text('无加密','None')}],false,'mailIMAPSecurity',account.imapSecurity||'tls')}</div></section><section class="mail-account-section"><h3>${text('发送邮件（SMTP）','Outgoing mail (SMTP)')}</h3><div class="mail-account-grid mail-account-endpoint-grid">${inputField(text('SMTP 主机','SMTP host'),account.smtpHost||'',true,false,'text','mailSMTPHost')}${portInputField(text('端口','Port'),String(account.smtpPort||465),true,'mailSMTPPort')}${selectField(text('安全方式','Security'),[{value:'tls',label:'TLS'},{value:'starttls',label:'STARTTLS'},{value:'none',label:text('无加密','None')}],false,'mailSMTPSecurity',account.smtpSecurity||'tls')}</div></section><section class="mail-account-section"><div class="mail-account-section-head"><h3>${text('认证','Authentication')}</h3><p class="mail-account-credential-note">${icon('info')}<span>${credentialNote}</span></p></div><div class="mail-account-grid mail-account-auth-grid">${selectField(text('认证方式','Authentication method'),[{value:'password',label:text('密码','Password')},{value:'authorization-code',label:text('授权码','Authorization code')}],false,'mailAuthMethod',authMethod)}${renderMailCredentialField(authMethod,draft)}</div></section></div>`;
  openModal({title:editing?text('编辑邮箱账号','Edit mail account'):text('新增邮箱账号','New mail account'),eyebrow:'MAIL AGENT / ACCOUNT',wide:true,dismissOnBackdrop:false,body,footer:`<button class="button" data-action="close-modal">${text('取消','Cancel')}</button><button class="button" data-action="save-mail-account-anyway">${icon('save')} ${text('保存账号','Save account')}</button><button class="button primary" data-action="test-save-mail-account">${icon('plug-zap')} ${text('测试并保存','Test and save')}</button>`});
  for (const [id, limit] of Object.entries({mailLabel:99,mailAddress:254,mailUsername:254,mailIMAPHost:253,mailSMTPHost:253})) document.getElementById(id)?.setAttribute('maxlength',String(limit));
  bindPortInput('mailIMAPPort');
  bindPortInput('mailSMTPPort');
  document.getElementById('mailAuthMethod')?.addEventListener('change',refreshMailCredentialField);
  document.getElementById('mailProvider')?.addEventListener('change',event=>{const p=providers.find(x=>x.id===event.target.value);if(!p)return;const set=(id,v)=>{const e=document.getElementById(id);if(e&&v!==undefined&&v!=='')e.value=v};set('mailIMAPHost',p.imapHost);set('mailIMAPPort',p.imapPort);set('mailIMAPSecurity',p.imapSecurity);set('mailSMTPHost',p.smtpHost);set('mailSMTPPort',p.smtpPort);set('mailSMTPSecurity',p.smtpSecurity);if(['password','authorization-code'].includes(p.auth)){set('mailAuthMethod',p.auth);refreshMailCredentialField()}});
}

function mailAccountFormPayload(){const value=id=>document.getElementById(id)?.value?.trim()||'';const authMethod=value('mailAuthMethod')||'password';const passwordInput=document.getElementById('mailCredentialPassword');const codeInput=document.getElementById('mailCredentialCode');if(passwordInput)state.mailCredentialDraft.password=passwordInput.value||'';if(codeInput)state.mailCredentialDraft.authorizationCode=codeInput.value||'';const credentials=state.mailCredentialDraft||{},useCode=mailAuthUsesAuthorizationCode(authMethod),imapPortText=value('mailIMAPPort'),smtpPortText=value('mailSMTPPort'),payload={id:value('mailAccountId')||`mail-${Date.now()}`,label:value('mailLabel'),address:value('mailAddress'),username:value('mailUsername'),provider:value('mailProvider'),protocol:'imap',imapHost:value('mailIMAPHost'),imapPort:Number(imapPortText),imapSecurity:value('mailIMAPSecurity'),smtpHost:value('mailSMTPHost'),smtpPort:Number(smtpPortText),smtpSecurity:value('mailSMTPSecurity'),authMethod,mailbox:'INBOX',enabled:true,password:useCode?'':credentials.password||'',authorizationCode:useCode?credentials.authorizationCode||'':''};Object.defineProperties(payload,{__imapPortText:{value:imapPortText,enumerable:false},__smtpPortText:{value:smtpPortText,enumerable:false}});return payload}
function clearMailAccountFormError() {
  document.querySelectorAll('.mail-account-form .input-invalid').forEach(element => {
    element.classList.remove('input-invalid');
    element.removeAttribute('aria-invalid');
  });
  const box=document.getElementById('mailAccountTestError');
  if (box) { box.hidden=true; box.textContent=''; }
}

function showMailAccountFormError(message, field='') {
  clearMailAccountFormError();
  const displayMessage=localizedMailAccountFormMessage(message);
  const input=field ? document.getElementById(field) : null;
  if (input) {
    input.classList.add('input-invalid');
    input.setAttribute('aria-invalid','true');
  }
  const box=document.getElementById('mailAccountTestError');
  if (box) {
    box.hidden=false;
    box.textContent=displayMessage;
    box.scrollIntoView({block:'nearest',behavior:'smooth'});
  }
  if (input) input.focus();
}

// Form errors can be generated after the modal has opened, so they bypass
// applyEnglishUI. Keep the final display boundary language-safe even when a
// new backend diagnostic has not yet been added to the compatibility catalog.
function localizedMailAccountFormMessage(message) {
  const raw=String(message || '').trim();
  if (state.lang !== 'en' || !raw) return raw;
  const translated=localizeEnglishValue(raw);
  return /[\u3400-\u9fff]/.test(translated)
    ? 'The mail account operation failed. Check the entered details and try again.'
    : translated;
}

function validateMailAccountForm(payload) {
  const validEmail=/^[^@\s]+@[^@\s]+\.[^@\s]+$/;
  const validHost=value=>value.length>0&&!/[\s/@]/.test(value);
  const validPort=value=>Number.isInteger(value)&&value>=1&&value<=65535;
  const validPortText=value=>/^[0-9]{1,5}$/.test(String(value||''));
  const security=value=>['tls','starttls','none'].includes(value);
  const characters=value=>Array.from(value||'').length;
  if (!payload.label) return {field:'mailLabel',message:text('邮箱账号名称不能为空。请填写便于识别的名称。','An account label is required. Enter a name that helps identify this mailbox.')};
  if (characters(payload.label)>99) return {field:'mailLabel',message:text('邮箱账号名称不能超过 99 个字符。','The account label must not exceed 99 characters.')};
  if (characters(payload.address)>254) return {field:'mailAddress',message:text('邮箱地址不能超过 254 个字符。','The email address must not exceed 254 characters.')};
  if (!validEmail.test(payload.address)) return {field:'mailAddress',message:text('邮箱地址格式无效，请填写完整地址，例如 name@example.com。','The email address is invalid. Enter a complete address, for example name@example.com.')};
  if (!payload.username) return {field:'mailUsername',message:text('用户名不能为空。通常与邮箱地址相同；请按邮箱服务商要求填写。','Username is required. It is usually the email address; follow your provider requirements.')};
  if (characters(payload.username)>254) return {field:'mailUsername',message:text('邮箱用户名不能超过 254 个字符。','The mailbox username must not exceed 254 characters.')};
  if (characters(payload.imapHost)>253) return {field:'mailIMAPHost',message:text('IMAP 主机名不能超过 253 个字符。','The IMAP hostname must not exceed 253 characters.')};
  if (!validHost(payload.imapHost)) return {field:'mailIMAPHost',message:text('IMAP 主机无效。请填写服务器域名或 IP 地址，不要包含协议、端口或路径。','IMAP host is invalid. Enter a server hostname or IP address without protocol, port, or path.')};
  if (!validPortText(payload.__imapPortText) || !validPort(payload.imapPort)) return {field:'mailIMAPPort',message:text('IMAP 端口无效。请输入 1 到 65535 的整数。','IMAP port is invalid. Enter an integer from 1 to 65535.')};
  if (!security(payload.imapSecurity)) return {field:'mailIMAPSecurity',message:text('IMAP 安全方式无效。请选择 TLS、STARTTLS 或无加密。','IMAP security is invalid. Choose TLS, STARTTLS, or None.')};
  if (characters(payload.smtpHost)>253) return {field:'mailSMTPHost',message:text('SMTP 主机名不能超过 253 个字符。','The SMTP hostname must not exceed 253 characters.')};
  if (!validHost(payload.smtpHost)) return {field:'mailSMTPHost',message:text('SMTP 主机无效。请填写服务器域名或 IP 地址，不要包含协议、端口或路径。','SMTP host is invalid. Enter a server hostname or IP address without protocol, port, or path.')};
  if (!validPortText(payload.__smtpPortText) || !validPort(payload.smtpPort)) return {field:'mailSMTPPort',message:text('SMTP 端口无效。请输入 1 到 65535 的整数。','SMTP port is invalid. Enter an integer from 1 to 65535.')};
  if (!security(payload.smtpSecurity)) return {field:'mailSMTPSecurity',message:text('SMTP 安全方式无效。请选择 TLS、STARTTLS 或无加密。','SMTP security is invalid. Choose TLS, STARTTLS, or None.')};
  return null;
}

function mailAccountErrorField(error) {
  const fields={label:'mailLabel',address:'mailAddress',username:'mailUsername',imapHost:'mailIMAPHost',imapPort:'mailIMAPPort',imapSecurity:'mailIMAPSecurity',smtpHost:'mailSMTPHost',smtpPort:'mailSMTPPort',smtpSecurity:'mailSMTPSecurity',protocol:'mailAuthMethod',backend:'mailProvider'};
  return fields[error?.details?.field] || '';
}

function localizedMailConnectionError(value) {
  const detail=String(value?.message || value || '');
  const lower=detail.toLowerCase();
  const component=/smtp/i.test(detail)?text('SMTP','SMTP'):text('IMAP','IMAP');
  if (lower.includes('no such host') || lower.includes('server misbehaving')) return text(`${component} 服务器地址无法解析。请检查主机名和 DNS 配置。`, `The ${component} server address could not be resolved. Check the hostname and DNS configuration.`);
  if (lower.includes('timeout') || lower.includes('deadline exceeded')) return text(`${component} 连接超时。请检查网络、防火墙、主机和端口。`, `The ${component} connection timed out. Check the network, firewall, host, and port.`);
  if (lower.includes('connection refused') || lower.includes('network is unreachable') || lower.includes('no route to host')) return text(`${component} 服务器不可达。请检查主机、端口、网络和防火墙。`, `The ${component} server is unreachable. Check the host, port, network, and firewall.`);
  if (lower.includes('tls') || lower.includes('handshake') || lower.includes('starttls')) return text(`${component} 加密连接失败。请确认端口与 TLS/STARTTLS 安全方式匹配。`, `The ${component} encrypted connection failed. Confirm that the port matches the TLS or STARTTLS setting.`);
  if (lower.includes('login') || lower.includes('auth') || lower.includes('authentication') || lower.includes('unsafe login') || lower.includes('认证') || lower.includes('登录')) return text(`${component} 登录认证失败。请检查用户名、密码或授权码，并确认邮箱服务已启用 IMAP/SMTP。`, `${component} authentication failed. Check the username, password or authorization code, and confirm IMAP/SMTP is enabled.`);
  return text(`${component} 连接测试失败。请检查主机、端口、安全方式和凭据。`, `${component} connection test failed. Check the host, port, security setting, and credential.`);
}

function localizedMailAccountError(error) {
  const code=String(error?.code || error?.details?.code || '');
  const raw=String(error?.message || error || '');
  if (!raw) return text('邮箱账号操作失败，请检查填写内容后重试。','The mail account operation failed. Check the entered details and try again.');
  if (code === 'MAIL_CONNECTION_FAILED') return localizedMailConnectionError(raw);
  if (code === 'MAIL_ACCOUNT_INVALID') {
    const field=String(error?.details?.field || error?.details?.details?.field || '');
    const fieldMessages={
      label: text('邮箱账号名称无效，请检查名称长度。','The account label is invalid. Check its length.'),
      address: text('邮箱地址无效，请填写完整的邮箱地址。','The email address is invalid. Enter a complete email address.'),
      username: text('邮箱用户名无效，请检查用户名内容。','The mailbox username is invalid. Check the username.'),
      imapHost: text('IMAP 主机无效，请填写服务器域名或 IP 地址。','The IMAP host is invalid. Enter a server hostname or IP address.'),
      smtpHost: text('SMTP 主机无效，请填写服务器域名或 IP 地址。','The SMTP host is invalid. Enter a server hostname or IP address.'),
      imapPort: text('IMAP 端口无效，请填写 1 到 65535 的整数。','The IMAP port is invalid. Enter an integer from 1 to 65535.'),
      smtpPort: text('SMTP 端口无效，请填写 1 到 65535 的整数。','The SMTP port is invalid. Enter an integer from 1 to 65535.'),
      imapSecurity: text('IMAP 安全方式无效，请选择 TLS、STARTTLS 或无加密。','The IMAP security setting is invalid. Choose TLS, STARTTLS, or None.'),
      smtpSecurity: text('SMTP 安全方式无效，请选择 TLS、STARTTLS 或无加密。','The SMTP security setting is invalid. Choose TLS, STARTTLS, or None.'),
      protocol: text('邮箱智能体目前只支持 IMAP 收件。','Email Agent currently supports IMAP receiving only.'),
      backend: text('邮箱后端配置无效，请使用支持的邮箱后端。','The mailbox backend is invalid. Choose a supported backend.'),
    };
    if (fieldMessages[field]) return fieldMessages[field];
  }
  const messages={
    MAIL_AGENT_UNAVAILABLE: text('邮箱智能体不可用，请检查服务状态。','Email Agent is unavailable. Check the service status.'),
    MAIL_AGENT_ENDPOINT_NOT_FOUND: text('邮箱智能体接口不存在。','The Email Agent endpoint was not found.'),
    MAIL_ACCOUNT_ID_REQUIRED: text('邮箱账号标识不能为空。','The mailbox identifier is required.'),
    MAIL_SECRET_REQUIRED: text('请输入密码或授权码。','Enter a password or authorization code.'),
    MAIL_SECRET_TOO_LARGE: text('邮箱安全凭据长度无效。','The mailbox credential length is invalid.'),
    MAIL_ACCOUNT_NOT_FOUND: text('邮箱账号不存在。','The mailbox account was not found.'),
    MAIL_ACCOUNT_BUSY: text('该邮箱账号仍有邮件任务正在运行，请等待任务完成后重试。','A mail task is still running for this account. Wait for it to finish and try again.'),
    MAIL_SECRET_STORE_FAILED: text('邮箱安全凭据保存失败，请重试。','The mailbox credential could not be saved. Try again.'),
    MAIL_ACCOUNT_ENDPOINT_NOT_FOUND: text('邮箱账号接口不存在。','The mailbox account endpoint was not found.'),
  };
  if (messages[code]) return messages[code];
  return localizedMailAccountFormMessage(raw);
}

function mailAccountAPIpayload(payload){const apiPayload={...payload};delete apiPayload.__imapPortText;delete apiPayload.__smtpPortText;return apiPayload}
async function persistMailAccountPayload(payload){await apiFetch(`/api/v1/mail-agent/accounts/${encodeURIComponent(payload.id)}`,{method:'PUT',body:JSON.stringify(mailAccountAPIpayload(payload))});state.mailAccountDraft=null;state.mailAgentSetupDraft=null;state.mailCredentialDraft={password:'',authorizationCode:''};closeModal();await loadMailApp();toast(text('账号已保存','Account saved'),text(payload.password||payload.authorizationCode?'账号和凭据已安全保存。':'账号已保存；使用前需补充密码或授权码。',payload.password||payload.authorizationCode?'The account and credential were saved securely.':'Account saved; add a password or authorization code before using it.'),'success')}
async function saveMailAccount(){const payload=mailAccountFormPayload(),validation=validateMailAccountForm(payload);if(validation){showMailAccountFormError(validation.message,validation.field);return}try{await persistMailAccountPayload(payload)}catch(e){const message=localizedMailAccountError(e);showMailAccountFormError(message,mailAccountErrorField(e));toast(text('账号保存失败','Account save failed'),message,'warning')}}
async function testAndSaveMailAccount(){
  if(state.mailAccountActionPending)return;
  const payload=mailAccountFormPayload();
  const validation=validateMailAccountForm(payload);
  if(validation){showMailAccountFormError(validation.message,validation.field);return;}
  setMailAccountActionPending(true, 'test');
  try {
    const result=await apiFetch(`/api/v1/mail-agent/accounts/${encodeURIComponent(payload.id)}/test-save`,{method:'POST',body:JSON.stringify(mailAccountAPIpayload(payload))});
    await loadMailApp();
    if(result?.tested && result.testPassed===false){
      showMailAccountFormError(text(`账号和凭据已保存，但连接测试未通过：${localizedMailConnectionError(result.testError)} 可修正信息后再次测试。`,`The account and credential were saved, but the connection test did not pass: ${localizedMailConnectionError(result.testError)} Correct the settings and test again.`));
      toast(text('账号已保存，连接测试未通过','Account saved, connection test failed'),localizedMailConnectionError(result.testError),'warning');
      return;
    }
    state.mailAccountDraft=null;
    state.mailAgentSetupDraft=null;
    state.mailCredentialDraft={password:'',authorizationCode:''};
    closeModal();
    toast(text('连接测试成功','Connection test passed'),text('IMAP 和 SMTP 已验证，邮箱账号已保存。','IMAP and SMTP were verified and the account was saved.'),'success');
  } catch(e) {
    showMailAccountFormError(localizedMailAccountError(e),mailAccountErrorField(e));
    toast(text('连接测试失败','Connection test failed'),text('账号尚未保存；可修正信息后重试，或选择“不测试，仍保存”。','The account was not saved. Correct the details and retry, or choose “Save without test”.'),'warning');
  } finally {
    setMailAccountActionPending(false);
  }
}
function setMailAccountActionPending(pending, action='test') {
  state.mailAccountActionPending = Boolean(pending);
  const testButton=document.querySelector('[data-action="test-save-mail-account"]');
  const saveButton=document.querySelector('[data-action="save-mail-account-anyway"]');
  if(testButton){testButton.disabled=pending;testButton.setAttribute('aria-busy',pending?'true':'false');testButton.innerHTML=pending&&action==='test'?`${icon('loader-circle')}${text('测试中','Testing')}`:`${icon('plug-zap')}${text('测试并保存','Test and save')}`;}
  if(saveButton){saveButton.disabled=pending;saveButton.setAttribute('aria-busy',pending?'true':'false');saveButton.innerHTML=pending&&action==='save'?`${icon('loader-circle')}${text('保存中','Saving')}`:`${icon('save')} ${text('保存账号','Save account')}`;}
  applyIcons();
}
async function saveMailAccountAnyway(){
  if(state.mailAccountActionPending)return;
  if(!window.confirm(text('连接测试尚未通过或未执行。仍要保存邮箱账号吗？没有填写新凭据时，已有凭据会保留；新账号需要在使用前补充凭据。','The connection has not passed a test. Save this account anyway? Existing credentials are retained if left blank; a new account needs credentials before use.')))return;
  const payload=mailAccountFormPayload(),validation=validateMailAccountForm(payload);if(validation){showMailAccountFormError(validation.message,validation.field);return;}setMailAccountActionPending(true,'save');
  try{await persistMailAccountPayload(payload)}catch(e){toast(text('账号保存失败','Account save failed'),localizedMailAccountError(e),'warning')}finally{setMailAccountActionPending(false)}
}
async function testMailAccount(id, button) {
  if (state.mailAccountTestingID) return;
  state.mailAccountTestingID = id;
  if (button) { button.disabled = true; button.setAttribute('aria-busy','true'); button.innerHTML = `${icon('loader-circle')}${text('测试中','Testing')}`; applyIcons(); }
  try {
    toast(text('正在测试邮箱连接','Testing mail connection'),text('正在验证 IMAP 和 SMTP。','Validating IMAP and SMTP.'),'info');
    await apiFetch(`/api/v1/mail-agent/accounts/${encodeURIComponent(id)}/test`,{method:'POST',body:'{}'});
    toast(text('邮箱连接正常','Mail connection is ready'),text('IMAP 和 SMTP 均已通过验证。','IMAP and SMTP both passed.'),'success');
  } catch(e) {
    toast(text('邮箱连接失败','Mail connection failed'),localizedMailAccountError(e),'warning');
  } finally {
    state.mailAccountTestingID = '';
    if (button && document.body.contains(button)) {
      button.disabled = false;
      button.removeAttribute('aria-busy');
      button.innerHTML = `${icon('plug-zap')}${text('测试','Test')}`;
      applyIcons();
    }
  }
}
function openSMTPSettings() {
  const settings = state.emailSettings || {};
  openModal({
    title: text('SMTP 发件配置', 'SMTP sending configuration'),
    eyebrow: text('邮箱配置 / SMTP', 'Email / SMTP'),
    wide: true,
    body: `<div class="form-grid">
      ${inputField(text('SMTP 主机','SMTP host'), settings.host || '', true, false, 'text', 'smtpHost')}
      ${portInputField(text('端口','Port'), String(settings.port || 587), true, 'smtpPort')}
      ${selectField(text('加密方式','Security'), [{value:'starttls',label:'STARTTLS (587)'},{value:'tls',label:'TLS / SSL (465)'},{value:'none',label:text('无加密（不推荐）','None (not recommended)')}], true, 'smtpSecurity', settings.security || 'starttls')}
      ${inputField(text('SMTP 账号','SMTP username'), settings.username || '', false, false, 'text', 'smtpUsername')}
      ${inputField(text('授权码 / 密码','Authorization code / password'), settings.configured ? text('留空保持原密码','Leave blank to keep current password') : '', true, false, 'password', 'smtpPassword')}
      ${inputField(text('发件人邮箱','From email'), settings.fromEmail || '', true, false, 'email', 'smtpFromEmail')}
      ${inputField(text('发件人显示名称','From display name'), settings.fromName || 'AI Assistant', false, false, 'text', 'smtpFromName')}
      ${inputField(text('用途标签','Purpose tag'), settings.purpose || 'primary-sender', false, false, 'text', 'smtpPurpose')}
      <div class="form-field full"><label>${text('测试收件人（可选）','Test recipient (optional)')}</label><input class="input" id="smtpTestTo" type="email" placeholder="someone@example.com" value="${escapeAttr(settings.fromEmail || '')}"><small>${text('保存后可点击邮箱页面的"发送连通性测试"按钮，邮件会发到此地址或发件人邮箱。','After saving you can click "Send connectivity test" on the email page; the message goes to this address or the configured From email.')}</small></div>
    </div>`,
    footer: `<button class="button ghost" data-action="close-modal">${text('取消','Cancel')}</button><button class="button primary" data-action="save-smtp-settings">${icon('save')}${text('保存 SMTP','Save SMTP')}</button>`,
  });
  bindPortInput('smtpPort');
}

async function saveSMTPSettings(button) {
  const portText = formText('smtpPort') || '587';
  const payload = {
    host: formText('smtpHost'),
    port: Number(portText),
    security: formText('smtpSecurity') || 'starttls',
    username: formText('smtpUsername'),
    password: document.getElementById('smtpPassword')?.value || '',
    fromEmail: formText('smtpFromEmail'),
    fromName: formText('smtpFromName') || 'AI Assistant',
    purpose: formText('smtpPurpose') || 'primary-sender',
  };
  if (!payload.host || !payload.fromEmail) {
    toast(text('请填写主机和发件邮箱', 'Host and From email are required'), '', 'warning');
    return;
  }
  if (!/^[0-9]{1,5}$/.test(portText) || payload.port < 1 || payload.port > 65535) {
    toast(text('端口无效', 'Invalid port'), text('端口必须是 1 到 65535 的整数。', 'Port must be an integer from 1 to 65535.'), 'warning');
    return;
  }
  const settings = state.emailSettings || {};
  const isFirstSave = !settings.configured;
  if (isFirstSave && !payload.password) {
    toast(text('首次保存需要填写授权码或密码', 'An authorization code or password is required for the first save'), '', 'warning');
    return;
  }
  if (button) { button.disabled = true; button.innerHTML = `${icon('loader-circle')}${text('保存中','Saving')}`; applyIcons(); }
  try {
    await apiFetch('/api/v1/email', { method: 'PATCH', body: JSON.stringify(payload) });
    await loadEmailSettings(true);
    closeModal();
    renderPage();
    toast(text('SMTP 已保存', 'SMTP saved'), text('连通性测试按钮已可用。', 'Connectivity test is now available.'), 'success');
  } catch (error) {
    if (button) { button.disabled = false; button.innerHTML = `${icon('save')}${text('保存 SMTP','Save SMTP')}`; applyIcons(); }
    toast(text('SMTP 保存失败', 'SMTP save failed'), error.message, 'warning');
  }
}

async function testEmailSettings(button) {
  // formText returns '' when no such input is on the page (the SMTP modal is
  // closed). emailAddressList returns an array. Normalize to a string before
  // splitting, and fall back to an empty payload — the backend uses the
  // configured From email as the default recipient.
  const raw = formText('smtpTestTo') || emailAddressList('emailComposeTo').join(',');
  const recipients = raw.split(/[;,，\s]+/).map(v => v.trim()).filter(Boolean);
  button.disabled = true;
  const original = button.innerHTML;
  button.innerHTML = `${icon('loader-circle')}${text('发送中','Sending')}`;
  applyIcons();
  try {
    const payload = recipients.length ? { to: recipients } : {};
    const result = await apiFetch('/api/v1/email/test', { method: 'POST', body: JSON.stringify(payload) });
    toast(text('SMTP 连通性测试成功', 'SMTP connectivity test passed'), result.message || text('已通过 SMTP 投递一封测试邮件。', 'A test email was delivered via SMTP.'), 'success');
  } catch (error) {
    toast(text('SMTP 连通性测试失败', 'SMTP connectivity test failed'), error.message || text('请检查 SMTP 配置或网络连通性。', 'Check SMTP configuration or network connectivity.'), 'warning');
  } finally {
    button.disabled = false;
    button.innerHTML = original;
    applyIcons();
  }
}

function channelLabel(channel) {
  const item = (state.openClawChannels || []).find(item => item.id === channel);
  return localizedChannelName(item || { id: channel, name: channel });
}

function localizedChannelName(channel) {
  const [zh, en] = localizedChannelNames(channel);
  return text(zh, en);
}

function localizedChannelNames(channel) {
  const id = String(channel?.id || channel || '').toLowerCase();
  const names = {
    'openclaw-weixin': ['微信', 'WeChat'],
    feishu: ['飞书 / Lark', 'Feishu / Lark'],
    wecom: ['企业微信', 'WeCom'],
    yuanbao: ['元宝', 'Yuanbao'],
    telegram: ['Telegram', 'Telegram'],
    discord: ['Discord', 'Discord'],
    whatsapp: ['WhatsApp', 'WhatsApp'],
  };
  const pair = names[id];
  return pair || [channel?.name || id];
}

function channelSkillAgentNames() {
  const seen = new Set();
  return (state.channelSkillDefinitions || []).filter(skill => {
    if (!skill.agentId || seen.has(skill.agentId)) return false;
    seen.add(skill.agentId);
    return true;
  });
}

function routeListText(values) {
  return Array.isArray(values) && values.length ? values.join('、') : text('未配置', 'Not configured');
}

function renderChannelSkillManagement() {
  const routes = state.channelSkillRoutes || [];
  const sessions = (state.channelSkillSessions || []).slice().sort((a,b) => String(b.updatedAt || '').localeCompare(String(a.updatedAt || ''))).slice(0, 8);
  const routeRows = routes.map(route => `<div class="setting-row channel-skill-route-row"><span class="setting-icon">${icon('workflow')}</span><div class="setting-copy"><strong>${escapeHTML(channelLabel(route.channel))} · ${escapeHTML(route.account)} <small class="secondary-text">${escapeHTML(route.agentId)}</small></strong><span>${text('发送人', 'Senders')}：${escapeHTML(routeListText(route.allowedSenders))} · ${text('会话', 'Chats')}：${escapeHTML(routeListText(route.allowedChats))}</span></div><span class="badge ${route.enabled ? 'green' : 'neutral'}">${route.enabled ? text('启用', 'Enabled') : text('停用', 'Disabled')}</span><div class="inline-actions compact-actions"><button class="button small" data-action="edit-channel-skill-route" data-id="${escapeAttr(route.id)}">${icon('pencil')}${text('编辑', 'Edit')}</button><button class="button small" data-action="toggle-channel-skill-route" data-id="${escapeAttr(route.id)}" data-enabled="${route.enabled ? 'true' : 'false'}">${icon(route.enabled ? 'power-off' : 'power')}${route.enabled ? text('停用', 'Disable') : text('启用', 'Enable')}</button><button class="table-icon" data-action="delete-channel-skill-route" data-id="${escapeAttr(route.id)}" title="${text('删除', 'Delete')}" aria-label="${text('删除', 'Delete')}">${icon('trash-2')}</button></div></div>`).join('');
  const sessionRows = sessions.map(session => `<div class="channel-skill-session"><div><strong>${escapeHTML(channelLabel(session.channel))} · ${escapeHTML(session.sender || session.conversation)}</strong><span>${escapeHTML(session.skillId || text('尚未选择功能', 'No skill selected'))} · ${escapeHTML(session.state || text('未知', 'Unknown'))}</span></div><small>${escapeHTML(formatLocalizedDateTime(session.updatedAt))}</small></div>`).join('');
  // Keep Skill and Memory management visible even while channel data is loading.
  const installed = state.openClawSkills?.skills;
  const skillRows = Array.isArray(installed) ? installed.map(s => `<div class="setting-row"><span class="setting-icon">${icon('sparkles')}</span><div class="setting-copy"><strong>${escapeHTML(s.name || s.id || 'Skill')}</strong><span>${escapeHTML(s.description || s.source || '')}</span></div></div>`).join('') : `<div class="empty-state compact-empty"><p>${text('点击刷新读取 OpenClaw 实际 Skill 列表。', 'Click refresh to read the real OpenClaw skill list.')}</p></div>`;
  return `<section class="panel channel-skill-panel"><header class="panel-head"><div><h3>${text('通道定制化 Skill', 'Channel Skills')}</h3><p>${text('配置通道入站授权，并管理 OpenClaw 实际 Skill。', 'Configure inbound channel authorization and manage OpenClaw skills.')}</p></div><div class="inline-actions">${refreshButton('refresh-channel-skill',text('刷新','Refresh channel skills'))}<button class="button primary small" data-action="new-channel-skill-route">${icon('plus')}${text('新增路由', 'New route')}</button></div></header><div class="channel-skill-section">${routeRows || `<div class="empty-state compact-empty"><p>${text('尚未配置入站路由。', 'No inbound routes configured.')}</p></div>`}</div><div class="channel-skill-section"><div class="section-head"><h4>${text('OpenClaw Skill 技能', 'OpenClaw skills')}</h4><div class="inline-actions">${refreshButton('refresh-openclaw-skills',text('读取列表','Refresh skills'))}<button class="button primary small" data-action="install-openclaw-skill">${icon('download')}${text('安装 Skill', 'Install skill')}</button></div></div>${skillRows}</div><div class="channel-skill-section">${sessionRows || `<div class="empty-state compact-empty"><p>${text('暂无通道 Skill 会话。', 'No channel skill sessions.')}</p></div>`}</div></section>`;
}

function channelSkillRouteForm(route = {}) {
  const agents = channelSkillAgentNames();
  const channelsOptions = (state.openClawChannels || []).map(channel => ({value: channel.id, label: `${localizedChannelName(channel)} (${channel.id})`}));
  const agentOptions = agents.map(skill => ({value: skill.agentId, label: `${skill.agentId}（${skill.name}）`}));
  openModal({title: route.id ? text('编辑通道 Skill 路由', 'Edit channel skill route') : text('新增通道 Skill 路由', 'New channel skill route'), eyebrow: text('通道绑定 / 入站授权', 'Channel binding / inbound authorization'), body: `<div class="form-grid">${selectField(text('通道', 'Channel'), channelsOptions.length ? channelsOptions : [{value:'feishu',label:`${text('飞书','Feishu')} (feishu)`}], false, 'channelSkillChannel', route.channel || 'feishu')}${inputField(text('账号', 'Account'), route.account || 'default', true, false, 'text', 'channelSkillAccount')}${selectField(text('默认 Agent', 'Default agent'), agentOptions, false, 'channelSkillAgent', route.agentId || agents[0]?.agentId || '')}<div class="form-field full"><label for="channelSkillSenders">${text('允许的发送人', 'Allowed senders')}</label><textarea class="textarea" id="channelSkillSenders" rows="3" placeholder="${text('每行一个 sender ID；全部允许填写 *', 'One sender ID per line; use * to allow all')}">${escapeHTML((route.allowedSenders || []).join('\n'))}</textarea></div><div class="form-field full"><label for="channelSkillChats">${text('允许的会话', 'Allowed chats')}</label><textarea class="textarea" id="channelSkillChats" rows="3" placeholder="${text('每行一个 conversation/chat ID；全部允许填写 *', 'One conversation/chat ID per line; use * to allow all')}">${escapeHTML((route.allowedChats || []).join('\n'))}</textarea></div><div class="form-field full"><label class="toggle-field"><input id="channelSkillEnabled" type="checkbox" ${route.id ? (route.enabled ? 'checked' : '') : 'checked'}><span>${text('启用该路由', 'Enable this route')}</span></label><small>${text('通道账号、发送人或会话必须与入站消息一致，才会进入 Skill 流程。', 'The channel account, sender or chat must match the inbound message before it enters the skill flow.')}</small></div></div>`, footer: `<button class="button ghost" data-action="close-modal">${text('取消', 'Cancel')}</button><button class="button primary" data-action="save-channel-skill-route" data-id="${escapeAttr(route.id || '')}">${icon('save')}${text('保存路由', 'Save route')}</button>`});
}

function channelSkillLines(id) {
  return formText(id).split(/\r?\n|[,，]/).map(value => value.trim()).filter(Boolean);
}

async function saveChannelSkillRoute(id = '') {
  const route = {id, channel: formText('channelSkillChannel'), account: formText('channelSkillAccount'), agentId: formText('channelSkillAgent'), allowedSenders: channelSkillLines('channelSkillSenders'), allowedChats: channelSkillLines('channelSkillChats'), enabled: Boolean(document.getElementById('channelSkillEnabled')?.checked)};
  if (!route.account || (!route.allowedSenders.length && !route.allowedChats.length)) { toast(text('路由信息不完整', 'Incomplete route'), text('请填写账号，并至少配置一个允许的发送人或会话。', 'Enter an account and at least one allowed sender or chat.'), 'warning'); return; }
  try { const data = await apiFetch('/api/v1/channel-skill/routes', {method:'PUT', body:JSON.stringify(route)}); upsertRecord(state.channelSkillRoutes, data.item); closeModal(); renderPage(); toast(text('Skill 路由已保存', 'Skill route saved'), text('入站授权规则已写入本机配置。', 'The inbound authorization rule was written to local configuration.'), 'success'); }
  catch (error) { toast(text('Skill 路由保存失败', 'Failed to save skill route'), error.message, 'warning'); }
}

async function toggleChannelSkillRoute(id, enabled) {
  const route = state.channelSkillRoutes.find(item => item.id === id); if (!route) return;
  try { const data = await apiFetch('/api/v1/channel-skill/routes', {method:'PUT', body:JSON.stringify({...route, enabled: !enabled})}); upsertRecord(state.channelSkillRoutes, data.item); renderPage(); toast(data.item.enabled ? '路由已启用' : '路由已停用', '后续入站消息会按新授权规则处理。', 'success'); }
  catch (error) { toast(text('路由状态更新失败', 'Failed to update route status'), error.message, 'warning'); }
}

async function deleteChannelSkillRoute(id) {
  if (!window.confirm(text('确定删除这条通道 Skill 路由吗？删除后该账号将不再接收定制化 Skill 指令。', 'Delete this channel skill route? The account will stop receiving custom skill commands.'))) return;
  try { await apiFetch(`/api/v1/channel-skill/routes/${encodeURIComponent(id)}`, {method:'DELETE'}); removeRecord(state.channelSkillRoutes, id); renderPage(); toast(text('路由已删除', 'Route deleted'), text('通道入站授权已撤销。', 'Inbound channel authorization was revoked.'), 'success'); }
  catch (error) { toast(text('路由删除失败', 'Failed to delete route'), error.message, 'warning'); }
}

function channelSearchText(channel) {
  return normalizeSearch([channel?.name,...localizedChannelNames(channel)].filter(Boolean).join(' '));
}

function compareChannelDisplayOrder(left, right) {
  const order = new Map([
    ['feishu', 0],
    ['openclaw-weixin', 1],
    ['wecom', 2],
    ['telegram', 3],
    ['whatsapp', 4],
  ]);
  const leftID = String(left?.id || '').toLowerCase();
  const rightID = String(right?.id || '').toLowerCase();
  const leftOrder = order.has(leftID) ? order.get(leftID) : Number.MAX_SAFE_INTEGER;
  const rightOrder = order.has(rightID) ? order.get(rightID) : Number.MAX_SAFE_INTEGER;
  return leftOrder - rightOrder || localizedChannelName(left).localeCompare(localizedChannelName(right), state.lang === 'en' ? 'en' : 'zh-CN');
}

function channelOperationBlockReason(channel, options = {}) {
  const requireEnabled = options.requireEnabled !== false;
	const operationState = state.openClawOperationState;
	const gatewayState = String(operationState?.gateway?.state || '').toLowerCase();
	if (operationState?.operation) {
		return {
			title: text('OpenClaw 正在处理操作', 'OpenClaw operation in progress'),
			message: operationState.operation.kind === 'gateway-restart'
				? text('OpenClaw 正在重启，请等待网关恢复后再操作通道。', 'OpenClaw is restarting. Wait for the gateway to recover before using channels.')
				: text('已有 OpenClaw 操作正在处理，请等待完成后再试。', 'Another OpenClaw operation is in progress. Wait for it to finish and try again.'),
		};
	}
	if (gatewayState && gatewayState !== 'ready') {
		return {
			title: gatewayState === 'failed' ? text('OpenClaw 启动失败', 'OpenClaw failed to start') : text('OpenClaw 正在启动', 'OpenClaw is starting'),
		message: gatewayState === 'failed'
			? text('请在系统页面查看状态或重启 OpenClaw，恢复后再操作通道。', 'Check the System page or restart OpenClaw, then use channels after it recovers.')
			: text('请等待 OpenClaw 完成启动，页面会自动恢复通道操作。', 'Wait for OpenClaw to finish starting. Channel actions will become available automatically.'),
		};
	}
  if (state.openClawModelsLoading && !state.openClawModels) {
    return {
      title: text('正在读取模型配置', 'Loading model configuration'),
      message: text('请等待模型配置读取完成后再操作通道。', 'Wait for the model configuration to finish loading before using channels.'),
    };
  }
  if (!testedConfiguredModelKeys().length) {
    return {
      title: text('请先配置模型', 'Configure a model first'),
      message: text('请先在模型页面添加模型并完成连通性测试，测试通过后才能使用通道功能。', 'Add a model on the LLM page and pass the connectivity test before using channel features.'),
    };
  }
  const info = (state.openClawChannels || []).find(item => item.id === channel);
  if (requireEnabled && info && !info.enabled) {
    return {
      title: text('通道尚未启用', 'Channel is disabled'),
      message: text('请先启用该通道，再进行扫码绑定或账号配置。', 'Enable this channel before QR binding or account configuration.'),
    };
  }
  return null;
}

function blockChannelOperation(channel, options = {}) {
  const reason = channelOperationBlockReason(channel, options);
  if (!reason) return false;
  toast(reason.title, reason.message, 'warning');
  return true;
}

function isChannelNoiseError(value) {
  const text = String(value || '').trim().toLowerCase();
  if (!text) return true;
  return text === 'not configured' || text === 'not configure' || text === 'not connected' || text.includes('not configured') || text.includes('not configure') || text.includes('not connected');
}

function renderChannelSettingRow(channel) {
  const installed = Boolean(channel.installed);
  const bundled = String(channel.origin || '') === 'bundled';
  const available = installed || bundled;
  const accountCount = Number(channel.accountCount||0);
  const installing = isChannelActionLoading(channel.id, 'install');
  const uninstalling = isChannelActionLoading(channel.id, 'uninstall');
  const binding = isChannelActionLoading(channel.id, 'bind');
  const toggling = isChannelActionLoading(channel.id, 'toggle');
	const busy = installing || uninstalling || binding || toggling;
	const globalBusy = Boolean(state.openClawOperationState?.operation) || Object.keys(state.channelActionLoading || {}).length > 0;
  const gatewayBlocked = Boolean(state.openClawOperationState?.gateway?.state && state.openClawOperationState.gateway.state !== 'ready');
	const controlsDisabled = busy || globalBusy || gatewayBlocked;
  const bindingBlock = channelOperationBlockReason(channel.id);
  const startBlock = channelOperationBlockReason(channel.id, { requireEnabled: false });
  const blockedAttrs = reason => reason ? `class="button primary small is-action-blocked" aria-disabled="true" title="${escapeAttr(reason.message)}"` : 'class="button primary small"';
  const installState = bundled
    ? (channel.enabled ? text('内置 · 已启用', 'Bundled · Enabled') : text('内置 · 未启用', 'Bundled · Disabled'))
    : (installed ? (channel.enabled ? text('已安装 · 已启用','Installed · Enabled') : text('已安装 · 未启用','Installed · Disabled')) : text('未安装','Not installed'));
  const lifecycleButton = channel.canUninstall
		? `<button class="button danger small" data-action="uninstall-channel" data-channel="${escapeAttr(channel.id)}" ${controlsDisabled?'disabled':''}>${uninstalling?`${icon('loader-circle')}${text('卸载中','Uninstalling')}`:`${icon('package-minus')}${text('卸载','Uninstall')}`}</button>`
		: (bundled ? `<button class="button small ${channel.enabled ? 'danger' : `primary${startBlock ? ' is-action-blocked' : ''}`}" data-action="toggle-channel-enabled" data-channel="${escapeAttr(channel.id)}" ${startBlock ? `disabled aria-disabled="true" title="${escapeAttr(startBlock.message)}"` : ''} ${controlsDisabled?'disabled':''}>${toggling?`${icon('loader-circle')}${text('处理中','Working')}`:`${icon(channel.enabled ? 'power-off' : 'power')}${channel.enabled ? text('停用','Disable') : text('启用','Enable')}`}</button>` : (!installed && channel.canInstall ? `<button class="button primary small${startBlock ? ' is-action-blocked' : ''}" data-action="install-channel" data-channel="${escapeAttr(channel.id)}" ${startBlock ? `aria-disabled="true" title="${escapeAttr(startBlock.message)}"` : ''} ${controlsDisabled?'disabled':''}>${installing?`${icon('loader-circle')}${text('安装中','Installing')}`:`${icon('package-plus')}${text('安装','Install')}`}</button>` : ''));
  const bindingMode = channel.id === 'openclaw-weixin' ? 'qr' : channel.bindingMode;
  const bindingButton = available
		? `<button ${blockedAttrs(bindingBlock)} data-action="open-channel-binding" data-channel="${escapeAttr(channel.id)}" ${controlsDisabled?'disabled':''}>${icon(binding?'loader-circle':bindingMode==='qr'?'qrcode':bindingMode==='login'?'log-in':'link')}${binding?text('绑定中','Binding'):bindingMode==='qr'?text('扫码绑定','QR binding'):bindingMode==='login'?text('登录绑定','Login to bind'):text('配置','Configure')}</button>`
    : '';
  const busyAction = installing ? 'install' : uninstalling ? 'uninstall' : binding ? 'bind' : toggling ? 'toggle' : '';
  const accountNames = Array.isArray(channel.accounts) && channel.accounts.length
    ? ` · ${text('账户','Accounts')}: ${channel.accounts.map(account => `<span class="channel-account-chip">${escapeHTML(account)}</span>`).join(' ')}`
    : '';
  const weComConflict = channel.id === 'wecom' && channel.lastError && !isChannelNoiseError(channel.lastError)
    ? `<div class="channel-inline-status error">${icon('triangle-alert')}<span>${escapeHTML(channelLocalizedMessage(channel.lastError))}</span></div>`
    : '';
  return `<div class="setting-row channel-setting-row ${busy ? 'is-loading' : ''}"><span class="setting-icon">${icon('message-circle')}</span><div class="setting-copy"><strong>${escapeHTML(localizedChannelName(channel))} <small class="secondary-text">${escapeHTML(channel.id)}</small></strong><span>${escapeHTML(channel.description||text('OpenClaw 聊天通道','OpenClaw chat channel'))} · ${escapeHTML(installState)} · ${text('已绑定账号','Bound accounts')} ${accountCount}${accountNames}</span>${weComConflict}${busy?`<div class="channel-install-progress"><div class="progress"><span></span></div><small>${escapeHTML(channelActionLoadingDetail(channel.id, busyAction) || text('正在处理，请稍候。','Processing, please wait.'))}</small></div>`:''}</div><div class="inline-actions compact-actions">${lifecycleButton}${bindingButton}</div></div>`;
}

function channelBusinessStatus(channel) {
  if (!channel.installed) return { label: text('未安装', 'Not installed'), className: 'neutral', description: text('当前通道包未安装，不能直接绑定。', 'This channel package is not installed yet and cannot be bound.') };
  if (!channel.enabled) return { label: text('已停用', 'Disabled'), className: 'amber', description: text('通道包已存在，但 OpenClaw 配置中尚未启用。', 'The channel package exists, but it has not been enabled in OpenClaw.') };
  if (channel.configured && channel.running) return { label: text('已连接', 'Connected'), className: 'green', description: text('账号已配置，通道正在运行。', 'The account is configured and the channel is running.') };
  if (channel.configured && channel.lastError && !isChannelNoiseError(channel.lastError)) return { label: text('绑定异常', 'Binding error'), className: 'red', description: `${text('账号已配置，但通道运行异常：', 'The account is configured, but the channel is failing: ')}${channel.lastError}` };
  if (channel.configured) return { label: text('已绑定', 'Bound'), className: 'green', description: text('账号凭据已写入 OpenClaw，当前未运行。', 'The account credentials were written to OpenClaw; the channel is currently not running.') };
  return { label: text('可绑定', 'Bindable'), className: 'blue', description: text('通道已启用但尚未绑定账号。', 'The channel is enabled but no account has been bound yet.') };
}

function humanScheduleValue(value) {
  const text = String(value || '').trim();
  const match = text.match(/^(\d+)([smhd])$/i);
  if (!match) return text;
  const unit = { s: '秒', m: '分钟', h: '小时', d: '天' }[match[2].toLowerCase()];
  return `${match[1]} ${unit}`;
}

function schedulerScheduleText(job) {
  if (job.scheduleKind && job.scheduleValue) {
    if (job.scheduleKind === 'every') return `每 ${humanScheduleValue(job.scheduleValue)}`;
    if (job.scheduleKind === 'at') return `一次性：${job.scheduleValue}`;
    return `Cron：${job.scheduleValue}${job.timezone ? ` · ${job.timezone}` : ''}`;
  }
  return job.schedule || '未设置';
}

function schedulerVisibleMeta(job) {
  return [
    ['任务调度', schedulerScheduleText(job)],
    ['最近执行', humanDateTime(job.lastRun, '尚未执行')],
    ['下次调度', humanDateTime(job.nextRun, job.enabled ? '等待计算' : '已关闭')],
  ];
}

function renderSchedulerSettings() {
  if (state.openClawJobsLoading && !scheduledJobs.length) {
    return `<section class="panel"><div class="empty-state">${icon('loader-circle')}<div><h3>正在读取 OpenClaw 定时任务</h3><p>正在复核调度器、内置任务和运行状态。</p></div></div></section>`;
  }
  const cronEnabled = state.openClawCronStatus?.enabled;
  const headerStatus = cronEnabled === true ? '调度器已启用' : cronEnabled === false ? '调度器已停用' : '调度器状态未知';
  const rows = scheduledJobs.map(job => {
    const finalStatus = schedulerFinalStatus(job);
    const detail = schedulerFinalDetail(job, finalStatus);
    const visibleMeta = schedulerVisibleMeta(job).map(([label, value]) => `<span><strong>${escapeHTML(label)}</strong>${escapeHTML(value)}</span>`).join('');
    const busy = isScheduleActionLoading(job.id);
    const toggling = isScheduleActionLoading(job.id, 'toggle');
    const running = isScheduleActionLoading(job.id, 'run');
    const nextEnabled = !job.enabled;
    return `<div class="setting-row scheduler-row"><span class="setting-icon">${icon(job.builtIn?'timer-reset':'calendar-clock')}</span><div class="setting-copy"><strong class="scheduler-job-name">${escapeHTML(job.name)}${job.builtIn?'<small class="scheduler-job-badge">内置</small>':''}</strong><div class="scheduler-visible-meta">${visibleMeta}</div></div><div class="inline-actions compact-actions scheduler-actions"><span class="button small scheduler-state-button ${finalStatus.className}" title="${escapeAttr(detail)}" aria-label="${escapeAttr(`${finalStatus.label}：${detail}`)}">${escapeHTML(finalStatus.label)}</span><button class="button small" data-action="run-schedule" data-id="${escapeAttr(job.id)}" ${job.enabled&&!busy?'':'disabled'}>${icon(running?'loader-circle':'play')}${running?'执行中':'立即执行'}</button><button class="button small" data-action="schedule-runs" data-id="${escapeAttr(job.id)}" ${busy?'disabled':''}>${icon('history')}运行记录</button><button class="button small" data-action="toggle-schedule" data-id="${escapeAttr(job.id)}" data-enabled="${nextEnabled?'true':'false'}" ${busy?'disabled':''}>${icon(toggling?'loader-circle':nextEnabled?'power':'power-off')}${toggling?'处理中':nextEnabled?'开启':'关闭'}</button><button class="table-icon" data-action="edit-schedule" data-id="${escapeAttr(job.id)}" title="编辑" ${busy?'disabled':''}>${icon('pencil')}</button>${job.builtIn?'':`<button class="table-icon" data-action="delete-schedule" data-id="${escapeAttr(job.id)}" title="删除" ${busy?'disabled':''}>${icon('trash-2')}</button>`}</div></div>`;
  }).join('') || `<div class="empty-state"><p>未读取到定时任务。</p></div>`;
  return `<section class="panel"><header class="panel-head"><div><h3>定时任务</h3><p>任务定义、启停、立即执行和运行记录均由 OpenClaw Cron 实际执行。</p></div><div class="inline-actions"><span class="badge ${cronEnabled === true ? 'green' : cronEnabled === false ? 'red' : 'amber'}">${headerStatus}</span>${refreshButton('refresh-openclaw-jobs','刷新并复核任务')}<button class="button small" data-action="new-schedule">${icon('plus')}新增任务</button></div></header>${state.openClawJobsError ? `<div class="model-warning error"><span>${icon('triangle-alert')} ${escapeHTML(state.openClawJobsError)}</span>${refreshButton('refresh-openclaw-jobs','重试定时任务')}</div>` : ''}<div class="scheduler-summary"><span>${icon('list-checks')} 共 ${scheduledJobs.length} 个任务</span><span>${scheduledJobs.filter(job=>job.builtIn).length} 个内置任务</span><span>${scheduledJobs.filter(job=>job.enabled).length} 个已开启</span></div>${rows}</section>`;
}

function schedulerFinalStatus(job) {
  const status = String(job.status || '').toLowerCase();
  const syncStatus = String(job.syncStatus || '').toLowerCase();
  const businessStatus = String(job.businessStatus || '').toLowerCase();
  if (syncStatus === 'unavailable' || syncStatus === 'error' || syncStatus === 'missing' || status === 'unsynced' || businessStatus === 'failed' || status === 'failed' || status === 'error') {
    return { label: '异常', className: 'red', summary: '悬浮查看异常详情。' };
  }
  if (!job.enabled || status === 'disabled') return { label: '关闭', className: 'neutral', summary: '任务已关闭，不会按计划触发。' };
  if (status === 'running' || businessStatus === 'syncing') return { label: '开启', className: 'blue', summary: '任务已开启，正在执行或同步。' };
  if (businessStatus === 'updated' || status === 'success' || status === 'ok') return { label: '正常', className: 'green', summary: '任务已开启，最近运行正常。' };
  if (businessStatus === 'needs_review') return { label: '正常', className: 'green', summary: '任务已开启，结果可在运行记录复核。' };
  return { label: '开启', className: 'blue', summary: '任务已开启，等待首次执行。' };
}

function schedulerFinalDetail(job, finalStatus) {
  const businessMessage = String(job.businessMessage || '').trim();
  const syncMessage = String(job.syncMessage || '').trim();
  const lastResult = String(job.lastResult || '').trim();
  const errorReason = [job.error, syncMessage, businessMessage, lastResult].map(value => String(value || '').trim()).find(Boolean);
  const statusText = finalStatus.label === '异常'
    ? `异常详情：${errorReason || '任务执行异常，请查看运行记录。'}`
    : finalStatus.summary;
  return [
    statusText,
    `任务调度：${schedulerScheduleText(job)}`,
    `最近执行：${humanDateTime(job.lastRun, '尚未运行')}`,
    `下次调度：${humanDateTime(job.nextRun, '暂未计算')}`,
  ].filter(Boolean).join('\n');
}

function renderModelSettings() {
  const data = state.openClawModels;
  const configuredModelList = getConfiguredModelList();
  const current = currentDefaultModelKey();
  const testedCount = configuredModelList.filter(model=>model.lastTestStatus==='passed').length;
  const defaultReady = isCurrentDefaultModelUsable();
  const heroStatus = defaultReady
    ? text(`默认模型已通过真实测试：${current}`, `Default model verified: ${current}`)
    : current
      ? text(`当前默认模型 ${current} 尚未通过真实测试。`, `Current default model ${current} has not passed the real test yet.`)
      : text('尚未选择可用默认模型。第一个真实测试通过的模型会自动成为默认模型。', 'No usable default model yet. The first model that passes a real test becomes the default automatically.');
  const gatewaySync = data?.gatewaySyncState === 'syncing'
    ? `<span class="badge warning">${icon('loader-circle')}${text('正在同步到 OpenClaw', 'Syncing to OpenClaw')}</span>`
    : data?.gatewaySyncState === 'failed'
      ? `<span class="badge danger" title="${escapeAttr(data?.gatewaySyncError||'')}">${icon('triangle-alert')}${text('OpenClaw 同步失败', 'OpenClaw sync failed')}</span>`
      : data?.gatewaySyncState === 'ready'
        ? `<span class="badge success">${icon('check')}${text('OpenClaw 已同步', 'OpenClaw synced')}</span>` : '';
  return `<section class="panel model-config-panel"><header class="panel-head"><div><h3>🤖 ${text('模型设置', 'LLM Settings')}</h3><p>${text('直接对齐 OpenClaw 原生模型配置：提供商、API Key/Token、接入区域、验证、测试和默认模型切换。', 'Aligned with OpenClaw native model setup: provider, API key/token, region, validate, test and default switching.')}</p>${gatewaySync}</div><div class="inline-actions">${refreshButton('refresh-openclaw-models',text('刷新配置状态','Refresh model status'))}</div></header>
    ${data?.error ? `<div class="model-warning"><span>${icon('triangle-alert')} ${escapeHTML(data.error)}</span>${refreshButton('refresh-openclaw-models',text('重试','Retry'))}</div>` : ''}
    <div class="model-config-body">
      <div class="model-warning model-warning-inline"><span>${icon(defaultReady?'check-circle-2':'info')}</span><span>${escapeHTML(heroStatus)}</span></div>
      <div class="model-native-actions">
        <button class="button primary" data-action="model-draft-new">${icon('plus')}${text('添加 OpenClaw 模型', 'Add LLM Model')}</button>
      </div>
      <div class="model-list-shell">
        <div class="model-list-head"><strong>${text('OpenClaw 模型配置', 'OpenClaw model configurations')}</strong><span>${text(`${configuredModelList.length} 个已保存 · ${testedCount} 个测试通过`, `${configuredModelList.length} saved · ${testedCount} tested`)}</span></div>
        <div class="model-status-list model-status-list-wide">${configuredModelList.map(model=>renderConfiguredModelRow(model,current)).join('')||`<div class="empty-state compact-empty"><p>${text('当前还没有已配置模型。', 'No configured models yet.')}</p></div>`}</div>
      </div>
    </div>
  </section>`;
}

function normalizeSearch(value) { return String(value||'').trim().toLowerCase(); }
function modelSearchText(model) { return normalizeSearch([model.key,model.name,model.input,model.source,...(model.tags||[])].join(' ')); }

function modelProvider(modelID) { return String(modelID||'').split('/')[0] || ''; }
function getModelCatalog() { return state.openClawModels?.catalogModels||state.openClawModels?.models||[]; }
function getConfiguredModelList() { return state.openClawModels?.configuredModels||[]; }
function configuredModelKeySet() { return new Set(getConfiguredModelList().map(model=>model.key)); }
function configuredModelKeys() { return getConfiguredModelList().map(model=>model.key).filter(Boolean); }
function currentDefaultModelKey() { return state.openClawModels?.resolvedDefault || state.openClawModels?.defaultModel || ''; }
function configuredModelEntry(modelKey) { return getConfiguredModelList().find(model=>model.key===modelKey) || null; }
function testedConfiguredModelKeys() { return getConfiguredModelList().filter(model=>model.lastTestStatus==='passed').map(model=>model.key); }
function providerDisplayName(provider='') {
  const key = String(provider || '').trim();
  const names = {
    anthropic: 'Anthropic', byteplus: 'BytePlus', 'byteplus-plan': 'BytePlus Plan', cohere: 'Cohere',
    deepseek: 'DeepSeek', meta: 'Meta', minimax: 'MiniMax', mistral: 'Mistral', moonshot: 'Moonshot',
    novita: 'Novita', nvidia: 'NVIDIA', 'ollama-cloud': 'Ollama Cloud', together: 'Together AI',
    volcengine: 'Volcengine', 'volcengine-plan': 'Volcengine Plan', xiaomi: 'Xiaomi',
    cerebras: 'Cerebras', chutes: 'Chutes', deepinfra: 'DeepInfra', fireworks: 'Fireworks AI',
    gmi: 'GMI Cloud', groq: 'Groq', kilocode: 'Kilo Gateway',
    qianfan: text('百度千帆', 'Baidu Qianfan'), 'qwen-oauth': 'Qwen OAuth',
    stepfun: text('阶跃星辰', 'StepFun'), 'stepfun-plan': 'StepFun Plan',
    'tencent-tokenhub': 'Tencent TokenHub', venice: 'Venice AI', zai: text('智谱 Z.AI', 'Z.AI'),
  };
  return names[key] || key || 'OpenClaw';
}

function localizedTextMessage(message, fallbackZh = '', fallbackEn = '') {
  const value = String(message || '').trim();
  if (value) return state.lang === 'en' ? value : value;
  return text(fallbackZh, fallbackEn);
}

function providerStatusesByKey() {
  const map = new Map();
  (state.openClawModels?.providers || []).forEach(provider => map.set(provider.provider, provider));
  return map;
}
function providerHasConfiguredModel(provider) {
  return configuredModelKeys().some(key => modelProvider(key) === String(provider || '').trim());
}
function modelProviders() {
  const providers = new Set();
  const apiProviders = state.openClawProviders?.providers || state.openClawModels?.providers || [];
  apiProviders.forEach(provider => {
    const value = String(provider.provider || '').trim();
    if (value) providers.add(value);
  });
  if (!providers.size) {
    getModelCatalog().forEach(model => {
      const provider = modelProvider(model.key);
      if (provider) providers.add(provider);
    });
  }
  return [...providers].sort((a,b)=>providerDisplayName(a).localeCompare(providerDisplayName(b),'en'));
}
function modelsForProvider(provider='', includeConfigured=true) {
  const selected = String(provider || '').trim();
  const configured = configuredModelKeySet();
  return getModelCatalog()
    .filter(model => modelProvider(model.key) === selected)
    .filter(model => includeConfigured || !configured.has(model.key) || model.key === state.modelDraftOriginalKey)
    .sort((a,b)=>(a.name || a.key).localeCompare(b.name || b.key, 'en'));
}
function isCurrentDefaultModelUsable() {
  const defaultModel = currentDefaultModelKey();
  if (!defaultModel) return false;
  const entry = configuredModelEntry(defaultModel);
  return Boolean(entry && entry.lastTestStatus === 'passed');
}
function normalizeAgentMessageModel(model='') {
  const selected = String(model || '').trim();
  const defaultModel = currentDefaultModelKey();
  return selected && selected !== defaultModel ? selected : '';
}
function agentSelectedModel(agentID) {
  return normalizeAgentMessageModel(state.agentModelSelections?.[agentID] || '');
}

function chatModelOptions(defaultModel='') {
  const seen = new Set();
  // Prefer the explicitly selected OpenClaw models.  Some gateway builds do
  // not echo the selection in `configuredModels` after a restart, while the
  // model records (and their persisted test state) are still available.
  const source = (state.openClawModels?.configuredModels?.length
    ? state.openClawModels.configuredModels
    : (state.openClawModels?.models || []));
  return source
    .filter(model=>model.key && (model.lastTestStatus==='passed' || model.key===defaultModel))
    .filter(model=>{
      if (seen.has(model.key)) return false;
      seen.add(model.key);
      return true;
    });
}
function providerEndpointSummary(provider) {
  const providerKey = String(provider || '').toLowerCase();
  const defaults = {
    deepseek: text('官方入口 api.deepseek.com', 'Official endpoint api.deepseek.com'),
    mistral: text('官方入口 api.mistral.ai', 'Official endpoint api.mistral.ai'),
    moonshot: text('官方入口 api.moonshot.cn', 'Official endpoint api.moonshot.cn'),
    novita: text('官方入口 api.novita.ai', 'Official endpoint api.novita.ai'),
    nvidia: text('官方入口 integrate.api.nvidia.com', 'Official endpoint integrate.api.nvidia.com'),
    together: text('官方入口 api.together.xyz', 'Official endpoint api.together.xyz'),
    anthropic: text('官方入口 api.anthropic.com', 'Official endpoint api.anthropic.com'),
    cohere: text('官方入口 api.cohere.com', 'Official endpoint api.cohere.com'),
    volcengine: text('火山方舟国内入口', 'Volcengine China endpoint'),
    'volcengine-plan': text('火山方舟国内入口', 'Volcengine China endpoint'),
    byteplus: text('BytePlus 国际入口', 'BytePlus international endpoint'),
    'byteplus-plan': text('BytePlus 国际入口', 'BytePlus international endpoint'),
  };
  if (providerKey !== 'minimax') return defaults[providerKey] || text('OpenClaw 默认入口', 'OpenClaw default endpoint');
  const url = state.openClawModels?.providerBaseUrls?.[providerKey] || '';
  if (url.includes('minimaxi.com')) return text('国内站 api.minimaxi.com', 'China endpoint api.minimaxi.com');
  if (url.includes('minimax.io')) return text('国际站 api.minimax.io', 'International endpoint api.minimax.io');
  return text('自动识别', 'Auto-detected');
}
function modelEndpointModeFor(provider) {
  const providerKey = String(provider || '').toLowerCase();
  const url = state.openClawModels?.providerBaseUrls?.[providerKey] || '';
  if (url.includes('minimaxi.com')) return 'domestic';
  if (url.includes('minimax.io')) return 'international';
  return 'auto';
}
function findModelByKey(key) {
  const models = [...getModelCatalog(), ...getConfiguredModelList()];
  return models.find(model=>model.key===key) || null;
}
function draftModelKey() {
  const catalog = getModelCatalog();
  if (!catalog.length) return state.modelDraftKey || '';
  const configured = configuredModelKeySet();
  const key = state.modelDraftKey;
  if (state.modelDraftMode === 'edit' && key && configured.has(key)) return key;
  if (state.modelDraftMode !== 'edit' && key && catalog.some(model=>model.key===key) && !configured.has(key)) return key;
  if (state.modelDraftMode !== 'edit') {
    state.modelDraftKey = '';
    return '';
  }
  state.modelDraftKey = '';
  return '';
}
function defaultModelForKeys(keys, preferred='') {
  keys = [...new Set((keys||[]).filter(Boolean))];
  if (!keys.length) return '';
  const current = currentDefaultModelKey();
  const tested = new Set(testedConfiguredModelKeys());
  if (current && keys.includes(current) && tested.has(current)) return current;
  if (preferred && keys.includes(preferred) && state.modelTestResult?.ok) return preferred;
  const passed = getConfiguredModelList().find(model=>keys.includes(model.key)&&model.lastTestStatus==='passed');
  return passed?.key || '';
}
function modelFamilyName(model) {
  return String(model?.name||model?.key||'').replace(/\s+(M|V|R|K|Opus|Sonnet|Haiku|Flash|Pro|Mini|Nano|Large|Medium|Small|Highspeed|Coding|Thinking|Preview|latest|\\d|\\.)[\w\s.:-]*$/i,'').trim() || String(model?.name||model?.key||'模型');
}
function modelFamilyKey(model) {
  const name = modelFamilyName(model).toLowerCase();
  return name || String(model?.key||'').split('/').slice(-1)[0].toLowerCase();
}
function modelFamilies(models=[]) {
  const groups = new Map();
  models.forEach(model=>{
    const key = modelFamilyKey(model);
    if (!groups.has(key)) groups.set(key,{key,name:modelFamilyName(model),models:[]});
    groups.get(key).models.push(model);
  });
  return [...groups.values()].sort((a,b)=>a.name.localeCompare(b.name,'zh-Hans-CN')).map(group=>({...group,models:group.models.sort((a,b)=>a.name.localeCompare(b.name,'zh-Hans-CN'))}));
}
function modelSeriesLabel(model) {
  const name = String(model?.name||'').trim();
  const key = String(model?.key||'').trim();
  const provider = key.split('/')[0] || '';
  const text = `${name} ${key}`.toLowerCase();
  const known = [
    ['minimax','MiniMax'],['deepseek','DeepSeek'],['claude','Claude'],['kimi','Kimi'],
    ['moonshot','Kimi'],['glm','GLM'],['doubao','Doubao'],['gemini','Gemini'],
    ['mistral','Mistral'],['codestral','Mistral'],['devstral','Mistral'],['magistral','Mistral'],
    ['llama','Llama'],['gpt','GPT'],['codex','Codex'],['nemotron','Nemotron'],
    ['xiaomi','Xiaomi'],['mimo','Xiaomi'],['ark','Ark'],['command','Command'],['seed','Seed'],
  ];
  const match = known.find(([token])=>text.includes(token));
  if (match) return match[1];
  const firstWord = name.split(/\s+/)[0] || provider || '模型';
  return firstWord.replace(/[-_]?v?\d[\w.:/-]*$/i,'').replace(/[-_]+$/,'') || firstWord;
}
function modelSeriesKey(model) {
  return normalizeSearch(modelSeriesLabel(model));
}
function modelVersionLabel(model) {
  const name = String(model?.name||model?.key||'').trim();
  const series = modelSeriesLabel(model);
  const escaped = series.replace(/[.*+?^${}()|[\]\\]/g,'\\$&');
  const value = name.replace(new RegExp(`^${escaped}[\\s:_-]*`,'i'),'').trim();
  return value || name;
}
function modelSeriesGroups(models=[]) {
  const groups = new Map();
  models.forEach(model=>{
    const key = modelSeriesKey(model);
    if (!groups.has(key)) groups.set(key,{key,name:modelSeriesLabel(model),models:[]});
    groups.get(key).models.push(model);
  });
  return [...groups.values()]
    .sort((a,b)=>a.name.localeCompare(b.name,'zh-Hans-CN'))
    .map(group=>({...group,models:group.models.sort((a,b)=>{
      const preferred = {minimax:'minimax',deepseek:'deepseek',claude:'anthropic',mistral:'mistral',kimi:'moonshot',glm:'byteplus',doubao:'volcengine',xiaomi:'xiaomi'}[group.key] || group.key;
      const providerA = modelProvider(a.key);
      const providerB = modelProvider(b.key);
      const directA = providerA===preferred ? 0 : 1;
      const directB = providerB===preferred ? 0 : 1;
      if (directA !== directB) return directA-directB;
      return modelVersionLabel(a).localeCompare(modelVersionLabel(b),'zh-Hans-CN');
    })}));
}
function renderModelSelectOptions(selected='', options={}) {
  const configured = configuredModelKeySet();
  let models = getModelCatalog().filter(model=>!options.onlyUnconfigured || !configured.has(model.key) || model.key===options.includeKey);
  if (selected && !models.some(model=>model.key===selected)) {
    const selectedModel = findModelByKey(selected);
    if (selectedModel) models = [selectedModel, ...models];
  }
  return (modelFamilies(models).map(group=>`<optgroup label="${escapeAttr(group.name)}">${group.models.map(model=>{
    const testLabel = model.lastTestStatus==='passed'?text('正常', 'OK'):model.lastTestStatus==='failed'?text('异常', 'Failed'):text('未测试', 'Untested');
    const configuredLabel = configured.has(model.key)?text('已配置', 'Configured'):text('待配置', 'Unconfigured');
    return `<option value="${escapeAttr(model.key)}" ${model.key===selected?'selected':''}>${escapeHTML(model.name)} · ${escapeHTML(model.key)}（${configuredLabel} / ${testLabel}）</option>`;
  }).join('')}</optgroup>`).join('') || `<option value="">${text('暂无模型', 'No models')}</option>`);
}
function renderModelTree(models, configuredKeys, current) {
  return modelFamilies(models).map(group=>{
    const allChecked = group.models.length > 0 && group.models.every(model=>configuredKeys.has(model.key));
    const someChecked = group.models.some(model=>configuredKeys.has(model.key));
    return `<div class="model-family">
      <label class="model-family-head"><input class="checkbox" type="checkbox" data-model-family="${escapeAttr(group.key)}" ${allChecked?'checked':''} data-indeterminate="${someChecked&&!allChecked?'true':'false'}"><span>${icon(someChecked?'folder-check':'folder')}</span><strong>${escapeHTML(group.name)}</strong><small>${group.models.length} 个版本</small></label>
      <div class="model-variant-list">${group.models.map(model=>renderModelVariant(model,configuredKeys.has(model.key),model.key===current)).join('')}</div>
    </div>`;
  }).join('') || `<div class="empty-state compact-empty"><p>未读取到模型目录。</p></div>`;
}
function renderModelVariant(model, checked, isDefault) {
  const testLabel = model.lastTestStatus==='passed'?text('正常', 'OK'):model.lastTestStatus==='failed'?text('异常', 'Failed'):text('未测试', 'Untested');
  return `<label class="model-variant ${isDefault?'is-default':''}">
    <input class="checkbox" type="checkbox" data-model-key="${escapeAttr(model.key)}" ${checked?'checked':''}>
    <span class="model-variant-copy"><strong>${escapeHTML(model.name)}</strong><small>${escapeHTML(model.key)}</small></span>
    <span class="model-variant-meta">${escapeHTML(model.input||'text')} · ${model.contextWindow?Number(model.contextWindow).toLocaleString()+' ctx · ':''}${escapeHTML(testLabel)}</span>
    ${isDefault?`<span class="badge green">${text('默认', 'Default')}</span>`:''}
  </label>`;
}
function renderConfiguredModelRow(model,current) {
  const statusText = modelStatusText(model.lastTestStatus);
  const active = state.modelDraftMode === 'edit' && state.modelDraftKey === model.key;
  const testing = state.modelTestLoading && state.testingModelKey === model.key;
  const endpoint = providerEndpointSummary(modelProvider(model.key));
  const passed = model.lastTestStatus === 'passed';
  const defaultBadge = model.key===current ? `<span class="badge blue">${text('默认', 'Default')}</span>` : '';
  const healthBadge = testing
    ? `<span class="badge amber">${text('检测中', 'Testing')}</span>`
    : passed
      ? `<span class="badge green">${text('测试通过', 'Tested')}</span>`
      : model.lastTestStatus==='failed'
        ? `<span class="badge red">${text('测试失败', 'Failed')}</span>`
        : `<span class="badge neutral">${text('未测试', 'Untested')}</span>`;
  const statusLine = testing
    ? text('正在验证真实模型调用并同步到 OpenClaw...', 'Testing the model and synchronizing it with OpenClaw...')
    : `${escapeHTML(statusText)} · ${escapeHTML(providerDisplayName(modelProvider(model.key)))} · ${escapeHTML(endpoint)}${model.lastTestAt?` · ${escapeHTML(formatLocalizedDateTime(model.lastTestAt))}`:''}${model.lastTestMessage?` · ${escapeHTML(shortModelTestMessage(model.lastTestMessage))}`:''}`;
  const operationBusy = Boolean(state.openClawOperationState?.operation) || ['starting', 'restarting', 'failed'].includes(String(state.openClawOperationState?.gateway?.state || '').toLowerCase());
  const defaultDisabled = model.key===current || state.modelTestLoading || operationBusy || !passed;
  const defaultTitle = passed ? text('设为 OpenClaw 默认模型', 'Set as OpenClaw default model') : text('必须先测试通过才能设为默认', 'Must pass a real test before becoming default');
  return `<div class="setting-row configured-model-row ${active?'is-editing':''} ${testing?'is-testing':''}"><span class="setting-icon">${icon(testing?'loader-circle':passed?'badge-check':'bot')}</span><div class="setting-copy"><strong>${escapeHTML(model.name)} <small class="secondary-text">${escapeHTML(model.key)}</small></strong><span>${statusLine}</span></div>${defaultBadge}${healthBadge}<div class="inline-actions compact-actions"><button class="button small" data-action="test-configured-model" data-model="${escapeAttr(model.key)}" title="${text('使用已保存 OpenClaw 配置测试', 'Test with saved OpenClaw credentials')}" ${state.modelTestLoading||operationBusy?'disabled':''}>${icon(testing?'loader-circle':'play')}${testing?text('测试中','Testing'):text('测试','Test')}</button><button class="button small" title="${escapeAttr(defaultTitle)}" data-action="select-default-model" data-model="${escapeAttr(model.key)}" ${defaultDisabled?'disabled':''}>${text('设为默认','Set default')}</button><button class="button danger small" data-action="delete-model-config" data-model="${escapeAttr(model.key)}" ${state.modelTestLoading||operationBusy?'disabled':''}>${icon('trash-2')}${text('删除','Delete')}</button></div></div>`;
}

function modelStatusText(status) {
  if (status === 'passed') return text('正常', 'OK');
  if (status === 'failed') return text('异常', 'Failed');
  return text('未测试', 'Untested');
}

function shortModelTestMessage(message) {
  const value = String(message || '').trim();
  if (!value) return '';
  if (state.lang === 'en') {
    const map = [
      ['真实模型调用验证通过；尚未保存模型配置', 'Real model call passed'],
      ['真实模型调用验证通过', 'Real model call passed'],
      ['API Key 已写入 OpenClaw，并完成真实模型调用验证', 'API key saved to OpenClaw and a real model test passed'],
      ['模型 API Key 或模型权限真实调用验证失败', 'Real API key or model-permission validation failed'],
      ['模型验证未通过', 'Model validation failed'],
      ['模型已通过真实调用测试，但写入 OpenClaw 默认模型失败', 'Real test passed, but writing the OpenClaw default model failed'],
      ['模型真实调用已通过，但 OpenClaw 模型同步未完成', 'The real model test passed, but OpenClaw model synchronization did not complete'],
      ['模型配置已写入 OpenClaw，但网关重启未完成', 'The model configuration was written to OpenClaw, but the Gateway restart did not complete'],
      ['API Key 写入 OpenClaw 失败', 'Failed to write the API key to OpenClaw'],
      ['模型接入区域写入 OpenClaw 失败', 'Failed to write the access region to OpenClaw'],
      ['公开来源能力写入 OpenClaw 失败', 'Failed to write public-source capability to OpenClaw'],
      ['模型提供商鉴权失败，请重新检查并更新 API Key', 'Model provider authentication failed. Check and update the API key.'],
      ['该模型提供商没有可用 API Key，请先输入 API Key 后再测试', 'No API key is available for this provider. Enter an API key and try again.'],
      ['模型提供商账户余额或额度不足，请充值或更换有额度的凭据', 'The provider account has insufficient balance or quota. Top up or use another credential.'],
      ['模型提供商当前触发限流，请稍后重试或检查账户并发限制', 'The model provider is rate-limiting requests. Try again later or check the account concurrency limit.'],
      ['无法连接模型提供商，请检查设备网络、DNS 和联网策略', 'Could not connect to the model provider. Check the network, DNS, and access policy.'],
      ['真实模型调用超时，请检查网络、提供商服务或模型响应状态', 'Real model call timed out. Check the network, provider service, or model response status.'],
    ];
    for (const [zh, en] of map) {
      if (value.includes(zh)) return en;
    }
  }
  return value.length > 42 ? `${value.slice(0, 42)}...` : value;
}

function localizedModelTestMessage(message) {
  const value = String(message || '').trim();
  if (!value) return '';
  if (state.lang === 'en') return shortModelTestMessage(value);
  return value.length > 42 ? `${value.slice(0, 42)}...` : value;
}

function channelLocalizedMessage(message, fallbackZh = '', fallbackEn = '') {
  const value = String(message || '').trim();
  if (!value) return text(fallbackZh, fallbackEn);
  if (state.lang !== 'en') {
    const chineseMappings = [
      ['Auth failure attempts exhausted (5 attempts). Please check botId/secret configuration.', '企业微信认证失败：Bot ID 或 Secret 无效，请从企业微信管理后台重新复制后重试。'],
      ['invalid bot_id or secret', '企业微信认证失败：Bot ID 或 Secret 无效，请从企业微信管理后台重新复制后重试。'],
      ['Authentication failed', '企业微信认证失败：Bot ID 或 Secret 无效，请从企业微信管理后台重新复制后重试。'],
      ['WhatsApp QR is ready. Open WhatsApp > Linked Devices and scan it.', 'WhatsApp 二维码已生成，请在 WhatsApp 的“已关联设备”中扫描。'],
      ['The WhatsApp QR was refreshed. Scan the newest code in WhatsApp > Linked Devices.', 'WhatsApp 二维码已刷新，请扫描最新二维码。'],
      ['WhatsApp scan confirmed. Writing account routing and restarting OpenClaw...', 'WhatsApp 扫码已确认，正在写入账号路由并重启 OpenClaw...'],
      ['WhatsApp scan confirmed. Writing account routing and starting the account connection...', 'WhatsApp 扫码已确认，正在写入账号路由并启动账号连接...'],
      ['WhatsApp scan confirmed. Authorization is retained while waiting for the OpenClaw Gateway, then account setup will continue automatically.', 'WhatsApp 扫码已确认，授权信息已保留；正在等待 OpenClaw Gateway，恢复后将自动完成账号配置。'],
      ['WhatsApp authorization is present. Account setup will continue automatically.', '已检测到 WhatsApp 授权，正在自动完成账号配置。'],
      ['WhatsApp pairing was confirmed on the phone. Credentials are being saved and the account connection will continue automatically; do not scan again.', '手机已确认关联 WhatsApp，正在保存凭据并自动建立账号连接，请勿再次扫码。'],
      ['WhatsApp is already linked and the existing connection is retained.', 'WhatsApp 已绑定，当前连接保持不变。'],
      ['WhatsApp is linked and the OpenClaw account connection is ready.', 'WhatsApp 已绑定，OpenClaw 账号连接已就绪。'],
      ['WhatsApp recovered the existing linked session', 'WhatsApp 已恢复现有绑定会话'],
      ['Scan this QR in WhatsApp → Linked Devices.', '请在 WhatsApp 的“已关联设备”中扫描此二维码。'],
      ['WhatsApp auth state is still stabilizing. Retry login in a moment.', 'WhatsApp 授权状态仍在同步，请稍后重试。'],
      ['WhatsApp account is not linked; start a new account binding instead', '该 WhatsApp 账号尚未绑定，请改用“绑定新账号”。'],
      ['WhatsApp relink could not log out the existing account:', 'WhatsApp 重新绑定前无法退出现有账号：'],
      ['WhatsApp relink could not clear the existing account credentials', 'WhatsApp 重新绑定前无法安全清理现有账号凭据。'],
      ['WhatsApp login session does not exist or has expired', 'WhatsApp 登录会话不存在或已过期。'],
      ['WhatsApp did not return a scannable QR code.', 'WhatsApp 未返回可扫描的二维码。'],
      ['WhatsApp login was replaced by a newer request.', '本次 WhatsApp 登录已被新的请求替换。'],
      ['WhatsApp QR update ended without an active QR.', 'WhatsApp 二维码会话已结束，当前没有有效二维码。'],
      ['No active WhatsApp login in progress.', '当前没有正在进行的 WhatsApp 登录。'],
      ['Failed to capture the active WhatsApp QR. Ask me to generate a new one.', '无法获取有效的 WhatsApp 二维码，请重新生成。'],
      ['Failed to render the WhatsApp QR:', 'WhatsApp 二维码渲染失败：'],
      ['Failed to start WhatsApp login:', 'WhatsApp 登录启动失败：'],
      ['Failed to get QR:', 'WhatsApp 二维码获取失败：'],
      ['Timed out waiting for WhatsApp QR', '等待 WhatsApp 二维码超时'],
      ['WhatsApp login failed:', 'WhatsApp 登录失败：'],
      ['WhatsApp authorization and configuration were saved, but the account did not become ready before the timeout. Check the Gateway and channel logs, then retry.', 'WhatsApp 授权和配置已保存，但账号未能在限定时间内就绪。请检查 Gateway 和通道日志后重试。'],
      ['invalid WhatsApp account id', 'WhatsApp 账号标识格式无效。'],
      ['decode OpenClaw WhatsApp logout response:', '无法解析 OpenClaw WhatsApp 退出响应：'],
      ['prepare WhatsApp plugin runtime:', 'WhatsApp 插件运行环境准备失败：'],
      ['start WhatsApp QR bridge:', 'WhatsApp 二维码 Bridge 启动失败：'],
      ['WhatsApp QR API is unavailable in this OpenClaw installation', '当前 OpenClaw 安装中缺少 WhatsApp 二维码接口'],
      ['WhatsApp QR bridge is closed', 'WhatsApp 二维码 Bridge 已关闭'],
      ['WhatsApp QR bridge response timed out', 'WhatsApp 二维码 Bridge 响应超时'],
      ['WhatsApp QR bridge stopped unexpectedly', 'WhatsApp 二维码 Bridge 意外停止'],
      ['decode framed WhatsApp QR bridge response:', 'WhatsApp 二维码 Bridge 响应解析失败：'],
      ['This WhatsApp login was replaced by a newer binding session.', '本次 WhatsApp 登录已被新的绑定会话替换。'],
      ['The WhatsApp binding session was closed before the QR code was scanned.', 'WhatsApp 二维码尚未扫码，本次绑定会话已关闭。'],
      ['WhatsApp reported a linked account, but its credentials were not saved', 'WhatsApp 已报告账号关联成功，但授权凭据未能保存'],
      ['another WhatsApp binding session is already in progress; finish or close it before starting another account', '已有一个 WhatsApp 绑定会话正在进行，请完成或关闭当前会话后再绑定其他账号。'],
      ['a WhatsApp binding is already being finalized; wait for it to finish before rebinding an account', 'WhatsApp 绑定正在完成账号配置和连接，请等待完成后再重新绑定。'],
      ['WhatsApp account is already linked as ', '该 WhatsApp 账号已绑定为 '],
      ['; use rebind existing account instead of adding it again', '；请使用“重新绑定已有账号”，不要重复添加。'],
      ['Login ended without a connection.', 'WhatsApp 登录已结束，但未建立连接。'],
      ['WhatsApp reported the session is logged out. Cleared cached web session; please scan a new QR.', 'WhatsApp 报告当前会话已退出，缓存会话已清理，请重新扫描二维码。'],
      ['Authorization and configuration are complete. The channel account is connecting. On slower devices or networks this can take longer; success will appear automatically when it is ready.', '授权和配置已完成，通道账号正在连接。设备性能或网络较慢时可能需要更长时间，连接就绪后会自动提示。'],
      ['The WhatsApp QR expired. Generate a new code and scan it promptly.', 'WhatsApp 二维码已过期，请重新生成后尽快扫描。'],
      ['Still waiting for the QR scan. Let me know when you’ve scanned it.', '正在等待 WhatsApp 扫码确认。'],
      ['QR already active. Scan it in WhatsApp → Linked Devices.', '二维码仍有效，请在 WhatsApp 的“已关联设备”中扫描。'],
    ];
    let translated = value;
    for (const [en, zh] of chineseMappings) translated = translated.split(en).join(zh);
    return translated;
  }
  const mappings = [
    ['读取 OpenClaw 插件目录失败', 'Failed to read the OpenClaw plugin catalog'],
    ['停用 OpenClaw 内置通道插件失败', 'Failed to disable the bundled OpenClaw channel plugin'],
    ['卸载 OpenClaw 通道插件失败', 'Failed to uninstall the OpenClaw channel plugin'],
    ['卸载命令完成，但无法复核 OpenClaw 插件目录', 'Uninstall completed, but the OpenClaw plugin catalog could not be verified'],
    ['卸载命令完成，但 OpenClaw 插件目录仍显示该通道已安装', 'Uninstall completed, but the OpenClaw plugin catalog still reports this channel as installed'],
    ['复核 OpenClaw 插件目录失败', 'Failed to verify the OpenClaw plugin catalog'],
    ['未在 OpenClaw 插件目录中找到通道', 'The channel was not found in the OpenClaw plugin catalog'],
    ['已安装但未启用，OpenClaw 返回状态为', 'is installed but not enabled; OpenClaw reported status'],
    ['通道插件已经安装并启用', 'The channel plugin is already installed and enabled'],
    ['通道插件已启用并通过 OpenClaw 目录复核', 'The channel plugin was enabled and verified in the OpenClaw catalog'],
    ['通道插件已安装、启用并通过 OpenClaw 目录复核', 'The channel plugin was installed, enabled, and verified in the OpenClaw catalog'],
    ['OpenClaw 通道插件已安装并启用。现在可以继续配置绑定。', 'The OpenClaw channel plugin was installed and enabled. You can configure a binding now.'],
    ['通道插件当前未安装', 'The channel plugin is not installed'],
    ['通道插件已卸载并通过 OpenClaw 目录复核', 'The channel plugin was removed and verified in the OpenClaw catalog'],
    ['OpenClaw 通道状态已更新。', 'The OpenClaw channel state was updated.'],
    ['请使用飞书移动端扫描二维码并确认授权。', 'Use the Feishu mobile app to scan the QR code and confirm authorization.'],
    ['请使用飞书移动端扫描二维码并确认授权', 'Use the Feishu mobile app to scan the QR code and confirm authorization'],
    ['Use the Feishu mobile app to scan二维码并确认授权。', 'Use the Feishu mobile app to scan the QR code and confirm authorization.'],
    ['Use the Feishu mobile app to scan二维码并确认授权', 'Use the Feishu mobile app to scan the QR code and confirm authorization'],
    ['等待飞书扫码确认', 'Waiting for Feishu scan confirmation'],
    ['飞书授权已确认，正在写入 OpenClaw 配置', 'Feishu authorization confirmed. Writing the OpenClaw configuration'],
	['飞书授权已确认，正在等待 OpenClaw 网关就绪后继续', 'Feishu authorization is confirmed. Waiting for the OpenClaw Gateway before continuing automatically'],
    ['飞书配置已写入，正在启动账号连接', 'The Feishu configuration was written. Starting the account connection'],
    ['OpenClaw 正在等待飞书账号连接就绪', 'OpenClaw is waiting for the Feishu account connection to become ready'],
    ['飞书配置已写入，正在重启 OpenClaw 网关', 'Feishu configuration was written. Restarting the OpenClaw gateway'],
    ['OpenClaw 网关已重启，正在等待飞书账号连接就绪', 'The OpenClaw gateway restarted. Waiting for the Feishu account connection to become ready'],
    ['授权、配置和网关重启已完成，通道账号正在连接。设备性能或网络较慢时可能需要更长时间，连接就绪后会自动提示。', 'Authorization, configuration, and gateway restart are complete. The channel account is connecting. On slower devices or networks this can take longer; success will appear automatically when it is ready.'],
    ['授权和配置已完成，通道账号正在连接。设备性能或网络较慢时可能需要更长时间，连接就绪后会自动提示。', 'Authorization and configuration are complete. The channel account is connecting. On slower devices or networks this can take longer; success will appear automatically when it is ready.'],
    ['通道账号正在连接，连接就绪后会自动提示', 'The channel account is connecting; success will appear automatically when it is ready'],
    ['等待微信扫码确认', 'Waiting for WeChat scan confirmation'],
    ['微信扫码已确认，正在重启 OpenClaw 网关并等待通道就绪', 'WeChat scan confirmed. Restarting the OpenClaw gateway and waiting for the channel to become ready'],
    ['OpenClaw 网关已重启，正在等待微信账号连接就绪', 'The OpenClaw gateway restarted. Waiting for the WeChat account connection to become ready'],
    ['网关已启动，但通道账号尚未就绪', 'The gateway started, but the channel account is not ready yet'],
    ['请使用微信扫描二维码确认登录', 'Scan the QR code with WeChat to confirm login'],
    ['微信扫码已确认，正在等待 OpenClaw 网关并启动账号连接', 'WeChat scan confirmed. The Gateway is recovering; the account connection will continue automatically once it is ready.'],
    ['微信扫码已确认，正在验证微信登录', 'WeChat scan confirmed. Verifying the WeChat login.'],
    ['微信扫码已确认，正在后台启动账号连接', 'WeChat scan confirmed. Starting the account connection in the background.'],
    ['微信已绑定，OpenClaw 配置已更新', 'WeChat is bound and the OpenClaw configuration was updated'],
    ['微信已绑定，OpenClaw 配置和网关已更新', 'WeChat is bound and the OpenClaw configuration and gateway were updated'],
    ['微信已绑定，OpenClaw 账号连接已就绪', 'WeChat is bound and the OpenClaw account connection is ready'],
    ['二维码已更新，请扫描最新二维码', 'The QR code has been updated. Please scan the latest code.'],
    ['该微信绑定会话已被新的绑定操作替换', 'This WeChat binding session was replaced by a newer binding request.'],
    ['准备微信 Agent 路由失败:', 'Failed to prepare the WeChat Agent routing:'],
    ['微信插件正在首次加载，请稍候后重试；若持续未完成，请检查 Gateway 和微信插件日志', 'The WeChat plugin is loading for the first time. Please retry shortly; if it does not complete, check the Gateway and WeChat plugin logs.'],
    ['微信插件正在初始化，Gateway 控制连接尚未恢复:', 'The WeChat plugin is initializing; the Gateway control connection has not recovered:'],
    ['微信插件正在初始化:', 'The WeChat plugin is initializing:'],
    ['微信通道 Gateway 注册状态无法确认:', 'The WeChat channel Gateway registration could not be confirmed:'],
    ['微信通道插件加载失败：Gateway 重启后仍未注册 openclaw-weixin；请检查 OpenClaw 插件加载日志:', 'The WeChat channel plugin did not register as openclaw-weixin after the Gateway restart. Check the OpenClaw plugin logs:'],
    ['等待微信通道注册超时:', 'Timed out waiting for WeChat channel registration:'],
    ['微信插件二维码接口不可用:', 'The WeChat plugin QR-code interface is unavailable:'],
    ['启动微信二维码服务失败:', 'Failed to start the WeChat QR-code service:'],
    ['生成微信二维码超时，请检查设备资源和网络后重试', 'Timed out generating the WeChat QR code. Check device resources and network, then retry.'],
    ['微信插件未返回可扫描二维码', 'The WeChat plugin did not return a scannable QR code.'],
    ['准备微信插件运行依赖失败:', 'Failed to prepare WeChat plugin runtime dependencies:'],
    ['微信二维码服务意外退出', 'The WeChat QR-code service stopped unexpectedly.'],
    ['解析微信二维码服务响应失败:', 'Failed to parse the WeChat QR-code service response:'],
    ['微信二维码生成失败：Failed to start login: TypeError: fetch failed', 'Unable to reach the WeChat QR login service. Check the device network, DNS, or proxy settings and try again.'],
    ['微信二维码生成失败：', ''],
    ['微信二维码服务连接失败，请检查设备网络、DNS 或代理设置后重试', 'Unable to reach the WeChat QR login service. Check the device network, DNS, or proxy settings and try again.'],
    ['微信扫码已确认，正在验证微信登录', 'WeChat scan confirmed. Verifying the WeChat login.'],
    ['正在等待微信扫码授权结果', 'Waiting for the WeChat QR authorization result.'],
    ['当前微信账号已绑定，本次未完成重新授权，原有绑定保持不变', 'This WeChat account is already bound. No new authorization was completed, and the existing binding remains unchanged.'],
    ['本次微信二维码已连续失效，绑定会话已停止。请重新生成二维码，并扫描最新二维码；如持续出现，请检查网络和系统时间。', 'This WeChat QR session expired repeatedly and was stopped. Generate a new QR code and scan the latest one. If it happens again, check the network and system time.'],
    ['二维码多次失效，连接流程已停止。请稍后再试。', 'The QR code expired repeatedly and this login session was stopped. Please try again later.'],
    ['多次输入错误，连接流程已停止。请稍后再试。', 'The verification code was entered incorrectly too many times, so this login session was stopped. Please try again later.'],
    ['登录流程异常，请重试。', 'The login flow encountered an error. Please try again.'],
    ['登录未完成，请重新扫码。', 'The login was not completed. Please scan the QR code again.'],
    ['微信登录失败：登录已完成但未读取到微信账号，请重试。', 'WeChat login completed, but no WeChat account was found. Please try again.'],
    ['微信登录失败：', 'WeChat login failed: '],
    ['微信登录失败：OpenClaw 网关重启失败', 'WeChat login failed: OpenClaw gateway restart failed'],
    ['微信登录失败：exit status 1', 'WeChat login failed: the login process exited before authorization completed. Check the network/DNS connection and try again.'],
    ['微信登录失败', 'WeChat login failed'],
    ['微信通道已停用，本次绑定收尾已取消', 'The WeChat channel was disabled, so this binding finalization was cancelled.'],
    ['微信通道已停用或绑定会话已取消', 'The WeChat channel was disabled or the binding session was cancelled.'],
    ['微信授权和配置已保存，但账号在等待时限内未连接就绪，请检查 Gateway 和通道日志后重试', 'WeChat authorization and configuration were saved, but the account did not become ready within the wait limit. Check the Gateway and channel logs, then retry.'],
    ['微信授权和配置已保存，但账号连接未就绪，请检查 Gateway 和通道日志后重试:', 'WeChat authorization and configuration were saved, but the account connection is not ready. Check the Gateway and channel logs, then retry:'],
    ['微信账号已连接，正在同步 OpenClaw Agent 路由', 'The WeChat account is connected. Synchronizing the OpenClaw Agent routing.'],
    ['微信登录会话不存在或已失效', 'The WeChat login session does not exist or has expired.'],
    ['微信绑定会话已取消', 'The WeChat binding session was cancelled.'],
    ['微信通道已停用，本次绑定会话已取消', 'The WeChat channel was disabled, so this binding session was cancelled.'],
    ['飞书已绑定，OpenClaw 配置和网关已更新', 'Feishu is bound and the OpenClaw configuration and gateway were updated'],
    ['飞书已绑定，OpenClaw 账号连接已就绪', 'Feishu is bound and the OpenClaw account connection is ready'],
    ['当前仅支持飞书扫码绑定', 'Only Feishu QR-code binding is supported.'],
    ['WhatsApp 已绑定，OpenClaw 账号连接已就绪', 'WhatsApp is bound and the OpenClaw account connection is ready'],
    ['WhatsApp 二维码服务不可用，请检查 OpenClaw WhatsApp 插件和安装包', 'The WhatsApp QR service is unavailable. Check the OpenClaw WhatsApp plugin and package.'],
    ['WhatsApp 二维码服务未返回具体错误', 'The WhatsApp QR service returned no error details'],
    ['WhatsApp 二维码生成失败：', 'Failed to generate the WhatsApp QR code: '],
    ['通道账号连接已就绪。', 'The channel account connection is ready.'],
    ['通道账号连接已就绪', 'The channel account connection is ready.'],
    ['飞书二维码会话不存在或已失效', 'The Feishu QR session does not exist or has expired'],
    ['飞书二维码生成失败', 'Failed to generate the Feishu QR code'],
    ['飞书扫码环境检查失败', 'Feishu QR environment check failed'],
    ['飞书未返回 device_code 或二维码地址', 'Feishu did not return a device code or QR URL'],
    ['飞书返回无效 JSON', 'Feishu returned invalid JSON'],
    ['当前飞书环境不支持 client_secret 扫码注册', 'The current Feishu environment does not support client_secret QR-code registration.'],
    ['二维码已过期，请重新生成', 'The QR code expired. Generate a new one.'],
    ['用户拒绝了飞书授权', 'The user denied Feishu authorization'],
    ['暂时无法连接飞书授权服务，将自动重试', 'Unable to reach the Feishu authorization service. Retrying automatically'],
    ['已识别为 Lark，正在切换授权区域', 'Lark was detected. Switching authorization region'],
    ['授权服务要求降低轮询频率，正在继续等待', 'The authorization service requested a slower polling interval. Waiting'],
    ['飞书授权失败', 'Feishu authorization failed'],
    ['飞书授权已确认，正在等待 OpenClaw 网关就绪后继续', 'Feishu authorization is confirmed. Waiting for the OpenClaw Gateway before continuing automatically'],
    ['授权成功，但写入 OpenClaw 配置或启动通道账号失败:', 'Authorization succeeded, but writing the OpenClaw configuration or starting the channel account failed:'],
    ['飞书授权和配置已保存，但账号在等待时限内未连接就绪，请检查 Gateway 和通道日志后重试', 'Feishu authorization and configuration were saved, but the account did not become ready within the wait limit. Check the Gateway and channel logs, then retry.'],
    ['通道账号就绪校验缺少通道或账号标识', 'The channel-account readiness check is missing a channel or account identifier.'],
    ['网关已启动，但通道账号尚未就绪（最后状态：', 'The Gateway started, but the channel account is not ready yet (last status: '],
    ['网关已启动，但通道账号尚未就绪:', 'The Gateway started, but the channel account is not ready yet:'],
    ['微信通道插件未在已就绪的 Gateway 中加载（连续确认 3 次）:', 'The WeChat channel plugin was not loaded in the ready Gateway after 3 consecutive checks:'],
    ['飞书请求失败', 'Feishu request failed'],
    ['无法连接 WhatsApp 服务，请确认系统代理或 VPN 已开启，并确保 A100/OpenClaw 进程可访问 web.whatsapp.com 和 mmg.whatsapp.net。技术信息：', 'Cannot reach WhatsApp. Make sure the system proxy or VPN is enabled and available to the A100/OpenClaw processes. Technical details: '],
    ['请使用飞书移动端扫描并确认授权。', 'Use the Feishu mobile app to scan and confirm authorization.'],
    ['请使用飞书移动端扫描', 'Use the Feishu mobile app to scan'],
    ['请使用 Lark 扫码确认。', 'Use the Lark app to scan and confirm.'],
    ['请重新生成二维码。', 'Please generate a new QR code.'],
    ['通道绑定成功', 'Channel bound successfully'],
    ['已写入 OpenClaw 并完成网关重启。', 'was written to OpenClaw and the gateway was restarted.'],
    ['通道绑定未完成', 'Channel binding incomplete'],
    ['通道绑定失败', 'Channel binding failed'],
    ['企业微信 Bot 已被另一实例连接，当前连接已被服务端断开。请停止其它设备、旧部署或测试环境中使用同一 Bot ID 的企业微信通道；仅保留一个实例后，再重启当前 OpenClaw Gateway。', 'This WeCom Bot is connected by another instance, so the server closed the current connection. Stop any other device, previous deployment, or test environment using the same Bot ID. Keep only one instance, then restart the current OpenClaw Gateway.'],
    ['企业微信认证失败：Bot ID 或 Secret 无效，请从企业微信管理后台重新复制后重试', 'WeCom authentication failed: the Bot ID or Secret is invalid. Copy both again from the WeCom Admin Console and retry.'],
    ['企业微信配置已保存，连接尚未确认；请稍后查看通道状态，无需重复保存。', 'WeCom configuration was saved, but the connection is not confirmed yet. Check the channel status shortly; do not save it again.'],
    ['读取企业微信原配置失败:', 'Failed to read the existing WeCom configuration:'],
    ['刷新企业微信插件注册表失败:', 'Failed to refresh the WeCom plugin registry:'],
    ['恢复保存前企业微信配置失败:', 'Failed to restore the previous WeCom configuration:'],
    ['已恢复保存前配置，但 Gateway 恢复失败:', 'The previous configuration was restored, but the Gateway failed to recover:'],
    ['无法连接 Telegram 服务，请检查设备网络、代理或 VPN；A100 已启用 IPv4 优先并会自动重试。', 'Telegram API is unreachable. Check the device network, proxy, or VPN. A100 enabled IPv4-first routing and will retry automatically.'],
    ['Telegram Bot Token 无效，请从 BotFather 重新复制 Token 后更新。', 'The Telegram Bot Token is invalid. Copy it again from BotFather and update it.'],
    ['Telegram Bot 正被其他实例占用，请停止其他运行中的 Bot 实例后重新连接。', 'The Telegram bot is already used by another instance. Stop the other instance and reconnect.'],
    ['Telegram 通道正在恢复，暂时无法接收消息；请点击“重新连接”，不要重复保存 Token。', 'The Telegram channel is recovering and cannot receive messages yet. Click “Reconnect”; do not save the token again.'],
    ['Telegram API 请求失败或超时，请检查网络、代理或 VPN 后点击“重新连接”。', 'The Telegram API request failed or timed out. Check the network, proxy, or VPN, then click “Reconnect”.'],
    ['配置已保存，但 Telegram 尚未确认连接。请检查网络或代理后稍后重试。', 'The configuration is saved, but Telegram has not confirmed the connection. Check the network or proxy and retry later.'],
  ];
  let translated = value;
  for (const [zh, en] of mappings) translated = translated.split(zh).join(en);
  return localizeEnglishValue(translated);
}

function formatLocalizedDateTime(value) {
  if (!value) return '';
  let date = new Date(value);
  if (Number.isNaN(date.getTime())) date = new Date(String(value).replace(' ', 'T'));
  if (Number.isNaN(date.getTime())) return String(value);
  const locale = state.lang === 'en' ? 'en-US' : 'zh-CN';
  return date.toLocaleString(locale, {
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
  });
}

function formatDurationMs(value) {
  const ms = Number(value || 0);
  if (!Number.isFinite(ms) || ms <= 0) return '';
  if (ms < 1000) return `${Math.round(ms)} ms`;
  const seconds = ms / 1000;
  if (seconds < 60) return `${seconds.toFixed(seconds >= 10 ? 0 : 1)} 秒`;
  const minutes = Math.floor(seconds / 60);
  const rest = Math.round(seconds % 60);
  return `${minutes} 分 ${rest} 秒`;
}

function formatLocalizedTime(value) {
  if (!value) return '';
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return String(value);
  const locale = state.lang === 'en' ? 'en-US' : 'zh-CN';
  return date.toLocaleTimeString(locale, {
    hour: '2-digit',
    minute: '2-digit',
  });
}

function applyModelTestResultToState(result) {
  const modelKey = result?.model;
  if (!modelKey || !state.openClawModels) return;
  const status = result.ok || result.generationOK ? 'passed' : 'failed';
  const message = result.message || (result.ok ? text('真实模型调用验证通过', 'Real model call passed') : text('模型验证未通过', 'Model validation failed'));
  const testedAt = result.testedAt || new Date().toISOString();
  for (const listName of ['models','catalogModels','configuredModels']) {
    const list = state.openClawModels[listName];
    if (!Array.isArray(list)) continue;
    list.forEach(model=>{
      if (model.key === modelKey) {
        model.lastTestStatus = status;
        model.lastTestMessage = message;
        model.lastTestAt = testedAt;
      }
    });
  }
  state.modelConfigured = isCurrentDefaultModelUsable();
}

function draftModelCatalog() {
  const configured = configuredModelKeySet();
  const editing = state.modelDraftMode === 'edit';
  let models = getModelCatalog().filter(model=>!configured.has(model.key) || (editing && model.key===state.modelDraftOriginalKey));
  if (editing && state.modelDraftKey && !models.some(model=>model.key===state.modelDraftKey)) {
    const model = findModelByKey(state.modelDraftKey);
    if (model) models = [model, ...models];
  }
  return models;
}

function draftModelFamilyKey() {
  const groups = modelSeriesGroups(draftModelCatalog());
  if (state.modelDraftFamilyKey && groups.some(group=>group.key===state.modelDraftFamilyKey)) return state.modelDraftFamilyKey;
  const selected = findModelByKey(state.modelDraftKey);
  return selected ? modelSeriesKey(selected) : '';
}

function renderModelFamilySelectOptions(selectedFamily='') {
  const options = modelSeriesGroups(draftModelCatalog()).map(group=>`<option value="${escapeAttr(group.key)}" ${group.key===selectedFamily?'selected':''}>${escapeHTML(group.name)}</option>`).join('');
  return `<option value="">${text('请选择模型系列', 'Select a model family')}</option>${options || `<option value="" disabled>${text('暂无可选模型', 'No models available')}</option>`}`;
}

function renderModelVersionSelectOptions(familyKey='', selected='') {
  if (!familyKey) return `<option value="">${text('请先选择模型系列', 'Select a model family first')}</option>`;
  const groups = modelSeriesGroups(draftModelCatalog());
  const group = groups.find(item=>item.key===familyKey);
  if (!group) return `<option value="">${text('请先选择模型系列', 'Select a model family first')}</option>`;
  const modelKey = selected && group.models.some(model=>model.key===selected) ? selected : '';
  return `<option value="">${text('请选择模型小版本', 'Select a model variant')}</option>${group.models.map(model=>`<option value="${escapeAttr(model.key)}" ${model.key===modelKey?'selected':''}>${escapeHTML(modelVersionLabel(model))} · ${escapeHTML(model.key)}</option>`).join('')}`;
}

function modelModalBusy() {
  return Boolean(state.modelModalOperation) || Boolean(state.modelTestLoading);
}

// Keep an unsaved credential only for the lifetime of this model dialog.
// Modal refreshes rebuild the password input while a test is running.
function clearModelDraftAPIKey() {
  state.modelDraftAPIKey = '';
  state.modelDraftAPIKeyProvider = '';
}

function preserveModelDraftAPIKey() {
  const input = document.getElementById('modelAPIKey');
  if (!input) return;
  state.modelDraftAPIKey = input.value;
  state.modelDraftAPIKeyProvider = document.getElementById('modelProviderSelect')?.value || state.modelProviderSelection || '';
}

function restoreModelDraftAPIKey() {
  const input = document.getElementById('modelAPIKey');
  const provider = document.getElementById('modelProviderSelect')?.value || state.modelProviderSelection || '';
  if (!input || !state.modelDraftAPIKey || state.modelDraftAPIKeyProvider !== provider) return;
  input.value = state.modelDraftAPIKey;
}

function beginModelModalOperation(operation) {
  if (modelModalBusy()) return false;
  state.modelModalOperation = operation;
  const token = ++state.modelModalOperationToken;
  refreshModelConfigurationModal();
  return token;
}

function endModelModalOperation(token) {
  if (token && token !== state.modelModalOperationToken) return;
  state.modelModalOperation = '';
  refreshModelConfigurationModal();
}

function renderModelConfigurationForm() {
  const editing = state.modelDraftMode === 'edit';
  const selectedKey = draftModelKey();
  const selectedProvider = state.modelProviderSelection || modelProvider(selectedKey) || modelProviders()[0] || '';
  const providerStatus = providerStatusesByKey().get(selectedProvider) || {};
  const providerModels = modelsForProvider(selectedProvider, editing);
  const modelValue = selectedKey && providerModels.some(model=>model.key===selectedKey) ? selectedKey : '';
  if (!modelValue && state.modelDraftKey) state.modelDraftKey = '';
  const endpointMode = modelEndpointModeFor(selectedProvider);
  const test = state.modelTestResult;
  const testText = state.modelTestLoading
    ? text('正在发起真实模型测试，ARM 设备可能需要更长时间。', 'Running a real model test. This can take longer on ARM devices.')
    : test ? `${test.ok?text('正常','OK'):text('异常','Failed')}：${escapeHTML(localizedModelTestMessage(test.message)||text('验证完成','Validation complete'))} · ${Number(test.durationMs||0).toLocaleString()} ms`
    : text('测试会发起真实调用；仅测试通过的模型可设为默认。', 'Test makes a real call; only a passing model can be set as default.');
  const providerOptions = modelProviders().map(provider => {
    const status = providerStatusesByKey().get(provider) || {};
    // A credential alone is not an A100 model configuration. Do not surface
    // orphaned OpenClaw profiles left after a model was deleted.
    const suffix = status.configured && providerHasConfiguredModel(provider) ? text(' · 已有凭据', ' · credential saved') : '';
    return `<option value="${escapeAttr(provider)}" ${provider===selectedProvider?'selected':''}>${escapeHTML(providerDisplayName(provider))}${suffix}</option>`;
  }).join('');
  const modelOptions = providerModels.map(model => `<option value="${escapeAttr(model.key)}" ${model.key===modelValue?'selected':''}>${escapeHTML(model.name || model.key)} · ${escapeHTML(model.key)}</option>`).join('');
  const credentialHint = selectedProvider === 'qwen-oauth'
    ? text('使用 portal.qwen.ai 的 Portal Token，不是百炼 API Key。已有凭据可留空复用。', 'Use the Portal Token from portal.qwen.ai, not a DashScope API key. Leave blank to reuse a saved credential.')
    : providerStatus.apiKeyConfigured && providerHasConfiguredModel(selectedProvider)
    ? text('该 provider 已有 OpenClaw 凭据。留空则继续使用已保存 Token；输入新值会覆盖当前 provider 的默认凭据。', 'This provider already has an OpenClaw credential. Leave blank to reuse it; enter a new value to replace the provider default credential.')
    : text('请输入该 provider 的 API Key 或 Token。保存和测试均不会回显明文。', 'Enter the provider API key or token. Saved credentials are never returned in plaintext.');
  return `<div class="form-grid model-modal-form">
    <div class="form-field"><label for="modelProviderSelect">Provider <span class="required">*</span></label><select class="select" id="modelProviderSelect">${providerOptions || '<option value="">No provider</option>'}</select><small>${text('OpenClaw 原生 provider。', 'Native OpenClaw provider.')}</small></div>
    <div class="form-field"><label for="modelVersionSelect">${text('模型', 'Model')} <span class="required">*</span></label><select class="select" id="modelVersionSelect" ${selectedProvider?'':'disabled'}><option value="">${text('请选择模型', 'Select a model')}</option>${modelOptions}</select><small>${text('模型 ID 会同步到 OpenClaw 模型列表和可用模型白名单。', 'The model ID is synchronized with the OpenClaw model catalog and allowlist.')}</small></div>
    <div class="form-field full"><label for="modelEndpointMode">${text('接入区域', 'Access region')}</label><select class="select" id="modelEndpointMode"><option value="auto" ${endpointMode==='auto'?'selected':''}>${text('自动识别', 'Auto')}</option><option value="domestic" ${endpointMode==='domestic'?'selected':''}>${text('国内', 'China')}</option><option value="international" ${endpointMode==='international'?'selected':''}>${text('国际', 'International')}</option></select><small>${text('仅对支持区域切换的 Provider 生效；其他 Provider 使用官方默认入口。', 'Applies only to providers that support regional endpoints; other providers use their official default endpoint.')}</small></div>
    <div class="form-field full"><label for="modelAPIKey">API Key / Token</label><div class="credential-field"><input class="input" id="modelAPIKey" type="password" autocomplete="new-password" placeholder="${editing?text('留空则使用已保存 Token', 'Leave blank to reuse the saved token'):text('请输入 API Key 或 Token', 'Enter API key or token')}"><button class="icon-button" type="button" data-action="toggle-api-key-input" title="${text('当前已隐藏，点击显示原文', 'Hidden. Show plaintext')}" aria-label="${text('当前已隐藏，点击显示原文', 'Hidden. Show plaintext')}">${icon('eye-off')}</button></div><small>${credentialHint}</small></div>
    <div class="model-test-summary full ${test?.ok?'success':test?'warning':''}">${icon(test?.ok?'badge-check':test?'triangle-alert':'info')}<span>${testText}</span><small class="model-modal-hint">${text('测试：真实调用，不保存。保存：仅保存。验证并保存：测试通过后保存并关闭。', 'Test: real call, no save. Save: save only. Validate & Save: save and close after a passing test.')}</small></div>
  </div>`;
}

function openModelConfigurationForm(mode='create', model='') {
  clearModelDraftAPIKey();
  state.modelDraftMode = mode === 'edit' ? 'edit' : 'create';
  state.modelDraftOriginalKey = state.modelDraftMode === 'edit' ? model : '';
  state.modelDraftKey = state.modelDraftMode === 'edit' ? model : '';
  state.modelProviderSelection = state.modelDraftMode === 'edit' ? modelProvider(model) : (state.modelProviderSelection || modelProviders()[0] || '');
  const selected = state.modelDraftMode === 'edit' ? (findModelByKey(state.modelDraftKey) || null) : null;
  state.modelDraftFamilyKey = selected ? modelSeriesKey(selected) : '';
  state.modelTestResult = null;
  state.modelModalOperation = '';
  state.modelModalOperationToken += 1;
  const title = state.modelDraftMode === 'edit' ? text('编辑 OpenClaw 模型', 'Edit LLM Model') : text('添加 OpenClaw 模型', 'Add LLM Model');
  openModal({
    title,
    eyebrow:'OPENCLAW 6.8 / MODELS',
    wide:true,
    dismissOnBackdrop:false,
    body:renderModelConfigurationForm(),
    footer:`<button class="button" data-action="close-modal">${text('取消','Cancel')}</button><button class="button primary" data-action="validate-model-config" ${modelModalBusy()?'disabled':''}>${icon(state.modelModalOperation==='validating'?'loader-circle':'shield-check')}${state.modelModalOperation==='validating'?text('验证中','Validating'):text('验证并保存','Validate')}</button><button class="button" data-action="test-model-config" ${modelModalBusy()?'disabled':''}>${icon(state.modelModalOperation==='testing'?'loader-circle':'play')}${state.modelModalOperation==='testing'?text('测试中','Testing'):text('测试','Test')}</button><button class="button" data-action="save-model-config" ${modelModalBusy()?'disabled':''}>${icon(state.modelModalOperation==='saving'?'loader-circle':'save')}${state.modelModalOperation==='saving'?text('保存中','Saving'):text('保存','Save')}</button>`
  });
}

async function openModelConfigurationFormWithProviders(mode='create', model='') {
  await Promise.allSettled([loadOpenClawProviders(true), loadOpenClawModels(true)]);
  openModelConfigurationForm(mode, model);
}

function refreshModelConfigurationModal() {
  if (document.getElementById('modalBackdrop')?.hidden) return;
  const body = document.getElementById('modalBody');
  const footer = document.getElementById('modalFooter');
  if (!body || !footer || !document.getElementById('modelVersionSelect')) return;
  preserveModelDraftAPIKey();
  body.innerHTML = renderModelConfigurationForm();
  restoreModelDraftAPIKey();
  footer.innerHTML = `<button class="button" data-action="close-modal">${text('取消','Cancel')}</button><button class="button primary" data-action="validate-model-config" ${modelModalBusy()?'disabled':''}>${icon(state.modelModalOperation==='validating'?'loader-circle':'shield-check')}${state.modelModalOperation==='validating'?text('验证中','Validating'):text('验证并保存','Validate')}</button><button class="button" data-action="test-model-config" ${modelModalBusy()?'disabled':''}>${icon(state.modelModalOperation==='testing'?'loader-circle':'play')}${state.modelModalOperation==='testing'?text('测试中','Testing'):text('测试','Test')}</button><button class="button" data-action="save-model-config" ${modelModalBusy()?'disabled':''}>${icon(state.modelModalOperation==='saving'?'loader-circle':'save')}${state.modelModalOperation==='saving'?text('保存中','Saving'):text('保存','Save')}</button>`;
  applyIcons();
}

function syncModelVersionSelect() {
  const family = document.getElementById('modelFamilySelect')?.value || '';
  state.modelDraftFamilyKey = family;
  const version = document.getElementById('modelVersionSelect');
  if (!version) return;
  version.innerHTML = renderModelVersionSelectOptions(family, '');
  version.disabled = !family;
  state.modelDraftKey = version.value || '';
  const endpoint = document.getElementById('modelEndpointMode');
  if (endpoint) endpoint.value = modelEndpointModeFor(modelProvider(state.modelDraftKey));
  state.modelTestResult = null;
  applyIcons();
}
function syncModelFamilyIndeterminate() {
  document.querySelectorAll('[data-model-family]').forEach(input=>{
    const familyBlock = input.closest('.model-family');
    const items = familyBlock ? [...familyBlock.querySelectorAll('[data-model-key]')] : [];
    const checked = items.filter(item=>item.checked).length;
    input.checked = items.length > 0 && checked === items.length;
    input.indeterminate = checked > 0 && checked < items.length;
  });
}
function selectedModelKeys() {
  return [...document.querySelectorAll('[data-model-key]:checked')].map(input=>input.dataset.modelKey).filter(Boolean);
}
function toggleModelFamily(input) {
  const familyBlock = input.closest('.model-family');
  if (!familyBlock) return;
  familyBlock.querySelectorAll('[data-model-key]').forEach(item=>{item.checked=input.checked;});
  input.indeterminate = false;
  state.modelTestResult=null;
  syncModelFamilyIndeterminate();
}
function updateModelSelection() {
  const modelSelect = document.getElementById('modelVersionSelect');
  if (modelSelect) state.modelDraftKey = modelSelect.value;
  const selected = findModelByKey(state.modelDraftKey);
  if (selected) state.modelDraftFamilyKey = modelSeriesKey(selected);
  const endpoint = document.getElementById('modelEndpointMode');
  if (endpoint) endpoint.value = modelEndpointModeFor(modelProvider(state.modelDraftKey));
  state.modelTestResult=null;
}

function updateModelFamilySelection() {
  const provider = document.getElementById('modelProviderSelect')?.value || '';
  if (provider !== state.modelProviderSelection) clearModelDraftAPIKey();
  state.modelProviderSelection = provider;
  state.modelDraftKey = '';
  state.modelTestResult = null;
  refreshModelConfigurationModal();
}

function blockModelOperation() {
  const operationState = state.openClawOperationState;
  const operation = operationState?.operation;
  const gatewayState = String(operationState?.gateway?.state || '').toLowerCase();
  const modelSyncing = String(state.openClawModels?.gatewaySyncState || '').toLowerCase() === 'syncing';
  if (operation) {
    toast(text('OpenClaw 正在处理操作', 'OpenClaw operation in progress'), operation.kind === 'gateway-restart'
      ? text('OpenClaw 正在重启，请等待网关恢复后再操作模型。', 'OpenClaw is restarting. Wait for the gateway to recover before using models.')
      : text('已有 OpenClaw 操作正在处理，请等待完成后再操作模型。', 'Another OpenClaw operation is in progress. Wait for it to finish before using models.'), 'warning');
    return true;
  }
  if (gatewayState && gatewayState !== 'ready') {
    toast(gatewayState === 'failed' ? text('OpenClaw 启动失败', 'OpenClaw failed to start') : text('OpenClaw 正在启动', 'OpenClaw is starting'), text('请等待 Gateway 就绪后再操作模型。', 'Wait for the Gateway to become ready before using models.'), 'warning');
    return true;
  }
  if (modelSyncing) {
    toast(text('OpenClaw 正在同步模型', 'OpenClaw is syncing models'), text('模型配置尚未应用完成，请等待同步结束后再操作。', 'The model configuration is still being applied. Wait for synchronization to finish before continuing.'), 'warning');
    return true;
  }
  return false;
}

async function selectDefaultModel(model) {
	if (blockModelOperation()) return;
  try {
    const entry = configuredModelEntry(model);
    if (!entry || entry.lastTestStatus !== 'passed') {
      toast(text('默认模型未更新', 'Default model not updated'), text('默认模型必须先通过真实连通性测试。', 'Default model must pass a real connectivity test first.'), 'warning');
      return;
    }
    if (!window.confirm(text(`确认将 ${entry.name || model} 设为默认模型？\n默认模型会被未单独选择模型的智能体、概览功能和定时任务使用，请确认它已经真实测试通过。`, `Set ${entry.name || model} as the default model?\nIt will be used by agents, overview widgets and scheduled jobs that do not choose a specific model.`))) return;
    const selectedModels = new Set(configuredModelKeys());
    if (!selectedModels.has(model)) selectedModels.add(model);
    await apiFetch('/api/v1/settings/model', { method: 'PATCH', body: JSON.stringify({ model: '', defaultModel: model, selectedModels:[...selectedModels], apiKey: '' }) });
    await loadOpenClawModels(true);
    toast(text('默认模型已更新', 'Default model updated'), model, 'success');
  } catch (error) {
    toast(text('默认模型设置失败', 'Default model update failed'), error.message, 'warning');
  }
}

function suggestedChannelAccount(channel, info) {
  const configured = new Set((Array.isArray(info?.accounts) ? info.accounts : []).map(value => String(value).trim()).filter(Boolean));
  if (!['feishu', 'telegram', 'whatsapp'].includes(channel) || !configured.size) return 'default';
  let index = configured.size + 1;
  let account = `${channel}-${index}`;
  while (configured.has(account)) account = `${channel}-${++index}`;
  return account;
}

function openChannelBinding(channel, options = {}) {
  if (blockChannelOperation(channel)) return;
  const info = (state.openClawChannels||[]).find(item=>item.id===channel);
  const installed = info ? (Boolean(info.installed) || String(info.origin || '') === 'bundled') : true;
  const mode = info?.bindingMode || (channel === 'feishu' ? 'qr' : 'config');
  const isWeixin = channel === 'openclaw-weixin';
  const isWhatsApp = channel === 'whatsapp';
  const isTelegram = channel === 'telegram';
  // WeChat's OpenClaw login is an interactive QR flow.  Some catalog
  // responses label it as "login", but the UI must render the QR panel and
  // start polling the async session just like Feishu.
  const isQR = isWeixin || isWhatsApp || (mode === 'qr' && channel === 'feishu');
  const isLogin = mode === 'login' && !isWeixin && !isWhatsApp;
  const alreadyBound = isWhatsApp ? Number(info?.accountCount || 0) > 0 : Number(info?.accountCount || 0) > 0 || Boolean(info?.configured);
  const configuredAccounts = [...new Set((Array.isArray(info?.accounts) ? info.accounts : []).map(value => String(value).trim()).filter(Boolean))];
  const suggestedAccount = suggestedChannelAccount(channel, info);
  const account = isTelegram && configuredAccounts.length ? configuredAccounts[0] : suggestedAccount;
  const structured = channel === 'a2a' || channel === 'reef';
  const credentialFields = channel === 'a2a'
    ? `<div class="form-field full"><label for="channelAdvertisedUrl">Advertised URL</label><input class="input" id="channelAdvertisedUrl" type="url" placeholder="https://your-gateway.example/a2a"><small>${text('公开在 A2A agent card 中的网关地址','Public gateway URL included in the A2A agent card')}</small></div><div class="form-field"><label for="channelPeer">Peer ID</label><input class="input" id="channelPeer" placeholder="partner-agent"></div><div class="form-field"><label for="channelPeerToken">Inbound Bearer Token</label><input class="input" id="channelPeerToken" type="password" autocomplete="off"></div><div class="form-field"><label for="channelPeerUrl">Peer URL</label><input class="input" id="channelPeerUrl" type="url" placeholder="https://peer.example/a2a"></div><div class="form-field"><label for="channelPeerOutboundToken">Outbound Bearer Token</label><input class="input" id="channelPeerOutboundToken" type="password" autocomplete="off"><small>${text('可选；用于调用该 peer','Optional; used for outbound peer calls')}</small></div>`
    : channel === 'reef'
      ? `<div class="form-field"><label for="channelRelayUrl">Relay URL</label><input class="input" id="channelRelayUrl" value="https://reefwire.ai" type="url"></div><div class="form-field"><label for="channelHandle">Handle</label><input class="input" id="channelHandle" placeholder="myclaw"></div><div class="form-field"><label for="channelEmail">Email</label><input class="input" id="channelEmail" type="email"></div><div class="form-field"><label for="channelRequestPolicy">Friend request policy</label><select class="select" id="channelRequestPolicy"><option value="code-only">code-only</option><option value="friends-of-friends">friends-of-friends</option><option value="open">open</option></select></div><div class="form-field"><label for="channelGuardProvider">Guard provider</label><select class="select" id="channelGuardProvider"><option value="openai">openai</option><option value="anthropic">anthropic</option></select></div><div class="form-field"><label for="channelGuardModel">Guard model</label><input class="input" id="channelGuardModel" value="gpt-5.6-terra"></div><div class="form-field"><label for="channelGuardEnv">Guard API key env</label><input class="input" id="channelGuardEnv" value="REEF_GUARD_OPENAI_KEY" placeholder="REEF_GUARD_OPENAI_KEY"></div><div class="form-field"><label for="channelGuardPolicy">Policy version</label><input class="input" id="channelGuardPolicy" value="reef-v1"></div><div class="form-field"><label for="channelGuardTimeout">Guard timeout (ms)</label><input class="input" id="channelGuardTimeout" type="number" value="30000" min="100" max="120000"></div>`
      : channel === 'telegram'
        ? `<div class="form-field full"><label for="channelToken">Telegram Bot Token</label><div class="mailbox-password-input"><input class="input" id="channelToken" type="password" autocomplete="off" placeholder="${configuredAccounts.length?text('更新 Token 时填写','Enter only to update the token'):'123456:ABC...'}"><button type="button" class="mailbox-password-toggle" data-action="toggle-channel-secret" data-target="channelToken" title="${text('当前已隐藏，点击显示原文','Hidden. Show plaintext')}" aria-label="${text('当前已隐藏，点击显示原文','Hidden. Show plaintext')}">${icon('eye-off')}</button></div><small id="telegramTokenHint">${configuredAccounts.length?text('当前账号已保存。只有更换 Bot Token 时才需要重新填写；私聊配对不需要重复输入 Token。','This account is already saved. Enter a Bot Token only when replacing it; direct-message pairing does not require the token again.'):text('从 BotFather 获取。保存后系统会连接 Bot，并继续等待首次私聊配对。','Get this from BotFather. After saving, the app connects the bot and continues waiting for the first direct-message pairing.')}</small></div>`
        : `<div class="form-field${channel==='wecom'?' full':''}"><label for="channelToken">${channel==='wecom'?'Bot ID':'Token'}</label><div class="mailbox-password-input"><input class="input" id="channelToken" type="password" autocomplete="off"><button type="button" class="mailbox-password-toggle" data-action="toggle-channel-secret" data-target="channelToken" title="${text('当前已隐藏，点击显示原文','Hidden. Show plaintext')}" aria-label="${text('当前已隐藏，点击显示原文','Hidden. Show plaintext')}">${icon('eye-off')}</button></div></div><div class="form-field${channel==='wecom'?' full':''}"><label for="channelSecret">Secret</label><div class="mailbox-password-input"><input class="input" id="channelSecret" type="password" autocomplete="off"><button type="button" class="mailbox-password-toggle" data-action="toggle-channel-secret" data-target="channelSecret" title="${text('当前已隐藏，点击显示原文','Hidden. Show plaintext')}" aria-label="${text('当前已隐藏，点击显示原文','Hidden. Show plaintext')}">${icon('eye-off')}</button></div></div>`;
  stopChannelQRPoll();
  state.channelQR = null;
  state.channelQRStartedAt = 0;
  openModal({
    title:isWeixin
      ? text('微信扫码绑定', 'WeChat QR binding')
      : isTelegram
        ? text('Telegram 配置与私聊配对','Telegram setup and direct-message pairing')
        : text(`${localizedChannelName(info||{id:channel})} 通道绑定`,`${localizedChannelName(info||{id:channel})} channel binding`),
    eyebrow:`OpenClaw / ${text('通道','Channel')}`,
    body:`<div class="channel-binding-layout">
      ${!installed?`<div class="model-warning"><span>${icon('triangle-alert')} ${text('当前通道包尚未安装，请先返回列表安装。','This channel package is not installed. Return to the list and install it first.')}</span></div>`:''}
      ${channel==='wecom' && info?.lastError && !isChannelNoiseError(info.lastError)?`<div class="channel-inline-status error">${icon('triangle-alert')}<span>${escapeHTML(channelLocalizedMessage(info.lastError))}</span></div>`:''}
      <section class="channel-binding-instructions"><div class="channel-section-title"><strong>${isTelegram?text('配置流程','Setup flow'):text('绑定方式','Binding method')}</strong><span>${isTelegram?text('账号 → 连接 → 配对','Account → Connection → Pairing'):isQR?text('扫码授权','QR authorization'):isLogin?text('OpenClaw 登录','OpenClaw login'):text('账号配置','Account setup')}</span></div><p>${isQR ? (isWeixin ? text('请使用微信扫描下方二维码并确认登录。登录完成后，系统会自动写入 OpenClaw、启动账号连接并复核就绪状态。','Scan the QR code with WeChat and confirm login. After approval, the system writes to OpenClaw, starts the account connection, and verifies readiness.') : isWhatsApp ? text('请在 WhatsApp 的“已关联设备”中扫描下方二维码。手机确认关联后无需再次扫码，系统会自动保存凭据并建立连接。','Open WhatsApp > Linked Devices and scan the QR code below. After confirming on the phone, do not scan again; credentials and the account connection will be completed automatically.') : text('请使用飞书移动端扫描下方二维码并确认授权。授权完成后，系统会自动写入 OpenClaw、启动账号连接并复核就绪状态。','Scan the QR code with the Feishu mobile app and confirm authorization. After approval, the system writes to OpenClaw, starts the account connection, and verifies readiness.')) : isLogin ? text('点击登录后，系统会调用 OpenClaw 的通道登录流程；如果 OpenClaw 返回二维码、网页登录或终端提示，请按返回提示完成。','After you click login, the system will call the OpenClaw channel login flow. If OpenClaw returns a QR code, web login, or terminal prompt, follow the returned instructions.') : channel === 'telegram' ? text('先保存 Bot Token 并确认连接，再向机器人发送一条私聊消息，最后在本弹窗批准配对。弹窗会保持打开并自动检查请求。','Save the Bot Token and confirm the connection, then send the bot a direct message and approve the pairing in this dialog. The dialog stays open and checks automatically.') : channel === 'wecom' ? text('一个企业微信账户只能绑定一个 OpenClaw，一个 OpenClaw 同时只能绑定一个企业微信账户。','A WeCom account can be bound to only one OpenClaw instance, and an OpenClaw instance can have only one WeCom account bound at a time.') : text('填写该通道所需的账号凭据，系统会调用 OpenClaw channels add 写入配置。','Fill in the credentials required by this channel. The system will call OpenClaw channels add to write the configuration.')} </p>${alreadyBound?`<div class="model-warning channel-existing-warning"><span class="channel-warning-icon">${icon('info')}</span><span class="channel-warning-copy">${isWhatsApp?text('当前已有 WhatsApp 账号。为避免重复连接，打开弹窗不会自动生成二维码；请明确选择“绑定新账号”或“重新绑定已有账号”。','WhatsApp accounts are already linked. To avoid duplicate connections, opening this dialog does not generate a QR automatically; explicitly choose “Bind new account” or “Rebind”.'):isTelegram?text('已进入现有 Telegram 账号的连接和私聊配对管理。只有明确点击“添加新账号”时才会创建新的账号标识。','You are managing an existing Telegram account and its direct-message pairing. A new account ID is created only after you explicitly click “Add account”.'):text('当前通道已有绑定账号；重新绑定会按 OpenClaw 通道规则覆盖或新增账号，建议先确认是否需要更换账号。','This channel already has bound accounts. Rebinding may overwrite or add accounts according to OpenClaw channel rules, so confirm before proceeding.')}</span></div>`:''}</section>
      <div class="form-grid channel-binding-fields">
        ${isTelegram?`<div class="form-field full"><label for="channelAccount">${text('1. Telegram 账号','1. Telegram account')}</label><div class="channel-rebind-control" id="telegramAccountControl"></div><small id="telegramAccountHint"></small></div>`:`<div class="form-field${channel==='wecom'?' full':''}"><label for="channelAccount">${isWhatsApp && alreadyBound ? text('新账号标识','New account ID') : text('账号','Account')}</label><input class="input" id="channelAccount" value="${escapeAttr(account)}" placeholder="${text('OpenClaw 账号标识','OpenClaw account ID')}"></div>`}
        ${isWhatsApp&&configuredAccounts.length?`<div class="form-field"><label for="whatsappRebindAccount">${text('重新绑定已有账号','Rebind an existing account')}</label><div class="channel-rebind-control"><select class="select" id="whatsappRebindAccount">${configuredAccounts.map(id=>`<option value="${escapeAttr(id)}">${escapeHTML(id)}</option>`).join('')}</select><button type="button" class="button danger" data-action="rebind-whatsapp-account">${icon('refresh-cw')}${text('重新绑定','Rebind')}</button></div></div>`:''}
        ${isQR&&!isWeixin&&!isWhatsApp?`<div class="form-field"><label for="channelDomain">${text('接入区域','Region')}</label><select class="select" id="channelDomain"><option value="feishu">${text('飞书（中国大陆）','Feishu (Mainland China)')}</option><option value="lark">${text('Lark（国际版）','Lark (International)')}</option></select><small>${text('按账号所在区域选择。','Choose according to the account region.')}</small></div>`:''}
        ${!isQR&&!isLogin?credentialFields:''}
      </div>
      ${channel==='wecom'?`<div id="channelAccountSaveStatus" class="channel-account-save-status" role="status" aria-live="polite" hidden></div>`:''}
      ${isQR?`<section class="channel-qr-section"><div class="channel-section-title"><strong>${text('二维码','QR code')}</strong><span>${(isWhatsApp||isWeixin)&&alreadyBound?text('等待选择','Waiting for action'):text('自动生成','Auto-generated')}</span></div><div class="channel-qr-panel" id="channelQRPanel"><div class="channel-qr-empty">${icon('qrcode')}<strong>${(isWhatsApp||isWeixin)&&alreadyBound?text('请选择绑定操作','Choose a binding action'):isWeixin?text('正在准备微信插件和二维码，请稍候...','Preparing the WeChat plugin and QR code. Please wait...'):text('正在生成二维码...','Generating QR code...')}</strong><span>${isWhatsApp&&alreadyBound?text('绑定不同手机号请点击“绑定新账号”；更换已有账号请点击对应的“重新绑定”。','Choose “Bind new account” for a different phone number, or use “Rebind” to replace an existing account.'):isWeixin&&alreadyBound?text('当前微信连接保持不变；只有点击“重新绑定”才会生成新二维码。','The current WeChat connection remains unchanged. A new QR code is generated only after you click “Rebind”.'):isWeixin?text('首次加载可能需要一分钟，完成后会直接显示二维码。','The first load can take up to one minute. The QR code will appear automatically.'):isWhatsApp?text('请在 WhatsApp 的“已关联设备”中扫描。二维码会自动刷新。','Scan it from WhatsApp Linked Devices. The code refreshes automatically.') : text('二维码只在本次绑定会话内有效。','The QR code is only valid for this binding session.')}</span></div></div></section>`:''}
      ${isLogin?`<section class="channel-qr-section"><div class="channel-section-title"><strong>${text('登录绑定','Login binding')}</strong><span>${alreadyBound?text('可重新绑定','Can rebind'):text('等待操作','Waiting')}</span></div><div class="channel-qr-panel" id="channelLoginPanel"><div class="channel-qr-empty">${icon('log-in')}<strong>${alreadyBound?text('当前已有绑定账号','Binding already exists'):text('点击下方登录绑定','Click login binding below')}</strong><span>${alreadyBound?text('如需更换账号，点击重新绑定后按 OpenClaw 返回提示操作。','To change the account, click rebind and follow the OpenClaw prompt.'):text('未绑定账号时不会先报错，点击登录绑定后再读取 OpenClaw 返回的扫码或网页登录提示。','No error appears before binding. Click login binding, then follow the QR or web prompt returned by OpenClaw.')}</span></div></div></section>`:''}
      ${channel==='telegram'?`<section class="channel-status-section"><div class="channel-section-title"><strong>${text('2. 连接状态','2. Connection status')}</strong><span id="telegramConnectionLabel">${info?.connected?text('已连接','Connected'):info?.configured?text('已配置','Configured'):text('等待保存','Waiting to save')}</span><button type="button" class="button small" id="telegramReconnect" data-action="reconnect-telegram" ${configuredAccounts.length?'':'disabled'}>${icon('refresh-cw')}${text('重新连接','Reconnect')}</button></div><div id="telegramConnectionPanel" class="channel-inline-status">${info?.connected?`${icon('check-circle-2')}<span>${text('Telegram Bot 已连接，可以继续完成私聊配对。','The Telegram bot is connected. Continue with direct-message pairing.')}</span>`:`${icon('info')}<span>${text('保存后会自动等待并复核 long polling 连接。','After saving, the long-polling connection is checked automatically.')}</span>`}</div></section><section class="channel-status-section"><div class="channel-section-title"><strong>${text('3. 私聊配对','3. Direct-message pairing')}</strong>${refreshButton("refresh-telegram-pairing",text("立即检查","Check now"),{id:"telegramPairingRefresh"})}</div><p class="channel-section-note">${text('连接成功后，请在 Telegram 中打开 Bot 并发送 /start（或任意私聊消息）。系统会自动发现 8 位配对请求；确认用户后点击批准。','After the connection succeeds, open the bot in Telegram and send /start (or any direct message). The app will detect the 8-character pairing request; verify the user and approve it.')}</p><label class="channel-pairing-account"><span>${text('配对账号','Pairing account')}</span><select class="select" id="telegramPairingAccount"></select></label><div id="telegramPairingPanel" class="telegram-pairing-panel"><span class="secondary-text">${configuredAccounts.length?text('正在等待私聊配对请求...','Waiting for a direct-message pairing request...'):text('请先保存 Bot Token。','Save the Bot Token first.')}</span></div></section>`:''}
    </div>`,
    footer:`<button class="button" data-action="close-modal">${text('关闭','Close')}</button>${isWhatsApp&&alreadyBound?`<button class="button primary" ${installed?'':'disabled'} data-action="start-whatsapp-new-binding">${icon('plus')}${text('绑定新账号','Bind new account')}</button>`:isWeixin&&alreadyBound?`<button class="button primary" ${installed?'':'disabled'} data-action="start-weixin-rebinding">${icon('refresh-cw')}${text('重新绑定','Rebind')}</button>`:isLogin?`<button class="button primary" ${installed?'':'disabled'} data-action="login-channel" data-channel="${escapeAttr(channel)}">${icon(alreadyBound?'refresh-cw':'log-in')}${alreadyBound?text('重新绑定','Rebind'):text('登录绑定','Login binding')}</button>`:!isQR?`<button class="button primary" ${installed?'':'disabled'} data-action="save-channel-account" data-channel="${escapeAttr(channel)}">${icon('save')}${isTelegram?(configuredAccounts.length?text('更新 Bot Token','Update Bot Token'):text('保存并继续配对','Save and continue pairing')):text('保存配置','Save configuration')}</button>`:''}`,
    dismissOnBackdrop: false,
    context: isQR
      ? { kind: 'channel-qr', channel, token: `${channel}-${Date.now()}-${Math.random().toString(16).slice(2)}` }
      : channel === 'telegram'
        ? { kind: 'channel-account', channel, token: `${channel}-${Date.now()}-${Math.random().toString(16).slice(2)}`, accounts: configuredAccounts, suggestedAccount }
        : null,
  });
  if (isTelegram) {
    renderTelegramAccountControl(configuredAccounts.length ? 'existing' : 'new', account);
    syncTelegramPairingAccounts(account);
  }
  if (isQR && installed && !((isWhatsApp || isWeixin) && alreadyBound)) {
    const start = () => saveChannelBinding(channel, {silent: Boolean(options.silent), feedback: Boolean(options.feedback)});
    if (options.silent) return start();
    setTimeout(()=>void start(), 0);
  }
  if (isTelegram && installed && configuredAccounts.length) setTimeout(()=>startTelegramPairingPoll(account), 0);
}

function stopChannelQRPoll() {
  if (state.channelQRPollTimer) {
    clearTimeout(state.channelQRPollTimer);
    state.channelQRPollTimer = null;
  }
}

function renderChannelQRPanel(data) {
  const target=document.getElementById('channelQRPanel');
  if (!target) return;
  if (!data) {
    target.innerHTML=`<div class="channel-qr-empty">${icon('qrcode')}<strong>${text('尚未生成二维码', 'QR code not generated yet')}</strong><span>${text('二维码只在本次绑定会话内有效。', 'The QR code is only valid for this binding session.')}</span></div>`;
    applyIcons();
    return;
  }
  const isWeixin = data.channel === 'openclaw-weixin';
  const isWhatsApp = data.channel === 'whatsapp';
  const connecting = data.status === 'connecting' || data.status === 'finalizing' || Boolean(data.finalizing);
  const inProgress = data.status === 'pending' || connecting;
  const pairingConfirmed = isWhatsApp && inProgress && Boolean(data.pairingConfirmed);
  const alreadyLinked = isWhatsApp && data.status === 'success' && !data.qrDataUrl && !data.qrUrl;
  const terminal = inProgress
    ? `<div class="channel-qr-progress"><div class="progress"><span></span></div><span>${escapeHTML(channelLocalizedMessage(data.message, connecting ? '通道账号正在连接，连接就绪后会自动提示' : isWeixin ? '等待微信扫码确认' : isWhatsApp ? '等待 WhatsApp 扫码确认' : '等待飞书扫码确认', connecting ? 'The channel account is connecting; success will appear automatically when it is ready' : isWeixin ? 'Waiting for WeChat scan confirmation' : isWhatsApp ? 'Waiting for WhatsApp scan confirmation' : 'Waiting for Feishu scan confirmation'))} · ${text('自动检查中', 'Auto-checking')}</span></div>`
    : `<div class="channel-qr-result ${data.status==='success'?'success':'error'}">${icon(data.status==='success'?'check-circle-2':'triangle-alert')}<span>${escapeHTML(channelLocalizedMessage(data.message, '绑定流程已结束', 'Binding flow finished'))}</span>${data.status==='expired'?refreshButton('refresh-channel-qr',text('刷新二维码','Refresh QR code')):''}</div>`;
  const visual = pairingConfirmed
    ? `<div class="channel-qr-empty">${icon('loader-circle')}<strong>${text('手机已确认关联','Pairing confirmed on the phone')}</strong><span>${text('正在保存凭据并建立连接，请勿再次扫码。','Saving credentials and establishing the connection. Do not scan again.')}</span></div>`
    : alreadyLinked
    ? `<div class="channel-qr-empty">${icon('check-circle-2')}<strong>${text('WhatsApp 已绑定', 'WhatsApp is linked')}</strong></div>`
    : data.qrDataUrl
      ? `<img class="channel-qr-image" src="${escapeAttr(data.qrDataUrl)}" alt="${text(isWeixin?'微信扫码二维码':isWhatsApp?'WhatsApp 扫码二维码':'飞书扫码二维码', isWeixin?'WeChat QR code':isWhatsApp?'WhatsApp QR code':'Feishu QR code')}">`
      : `<div class="channel-qr-fallback">${icon('link')}<span>${text('当前环境未生成图片二维码，请打开授权地址扫码：', 'No image QR was generated in this environment. Open the authorization URL and scan it:')}</span>${data.qrUrl?`<a href="${escapeAttr(data.qrUrl)}" target="_blank" rel="noopener">${escapeHTML(data.qrUrl)}</a>`:''}</div>`;
  const heading = alreadyLinked
    ? text('当前连接保持不变', 'The existing connection is retained')
    : pairingConfirmed
      ? text('正在完成 WhatsApp 设备关联', 'Completing WhatsApp device pairing')
      : connecting
      ? text('正在验证通道账号连接', 'Verifying the channel account connection')
      : text(isWeixin?'请使用微信扫描并确认登录':isWhatsApp?'请在 WhatsApp 的“已关联设备”中扫描':'请使用飞书移动端扫描', isWeixin?'Scan with WeChat and confirm login':isWhatsApp?'Scan from WhatsApp Linked Devices':'Use the Feishu mobile app to scan');
  target.innerHTML=`<div class="channel-qr-content">${visual}<div class="channel-qr-meta"><strong>${heading}</strong><span>${text('账号', 'Account')}: ${escapeHTML(data.account||'default')}${data.domain?` · ${text('区域','Region')}: ${escapeHTML(data.domain)}`:''}</span>${data.status==='pending'?`<small>${text('有效期至', 'Expires at')} ${escapeHTML(formatLocalizedDateTime(data.expiresAt))}</small>`:''}${terminal}</div></div>`;
  applyIcons();
}

function channelQRModalActive(channel, token) {
  return !document.getElementById('modalBackdrop').hidden
    && state.modalContext?.kind === 'channel-qr'
    && state.modalContext.channel === channel
    && state.modalContext.token === token;
}

function setWeixinRebindButtonLoading(loading) {
  const button = document.querySelector('[data-action="start-weixin-rebinding"]');
  if (!button) return;
  button.disabled = Boolean(loading);
  button.setAttribute('aria-busy', loading ? 'true' : 'false');
  button.innerHTML = loading
    ? `${icon('loader-circle')}${text('正在重新绑定','Rebinding')}`
    : `${icon('refresh-cw')}${text('重新绑定','Rebind')}`;
  applyIcons();
}

// WhatsApp QR creation is asynchronous. Keep the two explicit account
// actions mutually exclusive while the initial request is in flight, while
// leaving the normal QR scan and expiry behaviour unchanged afterwards.
function setWhatsAppBindingButtonLoading(loading, action = '') {
  const buttons = [
    ['start-whatsapp-new-binding', '新账号绑定中', 'Binding new account'],
    ['rebind-whatsapp-account', '正在重新绑定', 'Rebinding'],
  ];
  for (const [name, zh, en] of buttons) {
    const button = document.querySelector(`[data-action="${name}"]`);
    if (!button) continue;
    const active = Boolean(loading) && name === action;
    button.disabled = Boolean(loading);
    button.setAttribute('aria-busy', active ? 'true' : 'false');
    if (active) button.innerHTML = `${icon('loader-circle')}${text(zh, en)}`;
    else if (name === 'start-whatsapp-new-binding') button.innerHTML = `${icon('plus')}${text('绑定新账号','Bind new account')}`;
    else button.innerHTML = `${icon('refresh-cw')}${text('重新绑定','Rebind')}`;
  }
  applyIcons();
}

async function pollChannelQRCode(channel, sessionID, modalToken) {
  if (!channelQRModalActive(channel, modalToken)) return;
  try {
    const endpoint = channel === 'openclaw-weixin' || channel === 'whatsapp'
      ? `/api/v1/openclaw/channels/${encodeURIComponent(channel)}/login/${encodeURIComponent(sessionID)}/status`
      : `/api/v1/openclaw/channels/${encodeURIComponent(channel)}/qr/${encodeURIComponent(sessionID)}/status`;
    const data=await apiFetch(endpoint);
    if (!channelQRModalActive(channel, modalToken)) return;
    // A response from an older QR session must not overwrite a newer rebind
    // request in the same dialog.
    if (String(data?.sessionId || '') !== String(sessionID)) return;
    state.channelQR=data;
    renderChannelQRPanel(data);
    if (data.status==='pending' || data.status==='connecting' || data.status==='finalizing') {
      // Weixin and WhatsApp complete their handshakes asynchronously. Poll
      // their lightweight session endpoints at 1s so the UI does not add a
      // visible delay after the server has already confirmed the scan.
      const minimumInterval = channel === 'openclaw-weixin' || channel === 'whatsapp' ? 1 : 3;
      state.channelQRPollTimer=setTimeout(()=>void pollChannelQRCode(channel,sessionID,modalToken),Math.max(Number(data.interval||5),minimumInterval)*1000);
      return;
    }
    if (data.status==='success') {
      toast(text('通道绑定成功','Channel bound successfully'),channelLocalizedMessage(data.message, '通道账号连接已就绪。', 'The channel account connection is ready.'),'success');
      // Refresh the catalog first, then apply the live status last. Running
      // both requests in parallel let the slower catalog response overwrite
      // a real connected/running result on constrained hosts.
      await loadOpenClawChannels(true).catch(()=>null);
      await refreshChannelStatus(channel).catch(()=>null);
    } else {
      toast(text('通道绑定未完成','Channel binding incomplete'),channelLocalizedMessage(data.message, '请重新生成二维码。', 'Please generate a new QR code.'),'warning');
    }
  } catch(error) {
    if (!channelQRModalActive(channel, modalToken)) return;
    state.channelQR = { ...(state.channelQR || {}), channel, status: 'error', message: error.message };
    const target=document.getElementById('channelQRPanel');
    if(target)target.innerHTML=`<div class="channel-qr-result error">${icon('triangle-alert')}<span>${text('轮询绑定状态失败：','Failed to poll binding status:')}${escapeHTML(channelLocalizedMessage(error.message))}</span></div>`;
    applyIcons();
    toast(text('通道绑定状态读取失败','Failed to read channel binding status'),channelLocalizedMessage(error.message),'warning');
  }
}

async function saveChannelBinding(channel, options = {}) {
  if (blockChannelOperation(channel)) return;
  const silent = Boolean(options.silent);
  const feedback = Boolean(options.feedback);
	const isWeixin = channel === 'openclaw-weixin';
	const isWhatsApp = channel === 'whatsapp';
	let weixinRebindButtonLoading = false;
	let whatsAppBindingButtonLoading = false;
  if (feedback) state.channelQRRefreshError = '';
  const modalToken = state.modalContext?.kind === 'channel-qr' && state.modalContext.channel === channel
    ? state.modalContext.token
    : '';
  if (!channelQRModalActive(channel, modalToken)) return;
  stopChannelQRPoll();
  try {
    if (isWeixin && state.weixinQRStartPromise) return;
		if (isWeixin) {
			setWeixinRebindButtonLoading(true);
			weixinRebindButtonLoading = true;
		}
		if (isWhatsApp) {
			setWhatsAppBindingButtonLoading(true, options.force ? 'rebind-whatsapp-account' : 'start-whatsapp-new-binding');
			whatsAppBindingButtonLoading = true;
		}
    if (isWeixin && state.weixinQRCancelPromise) await state.weixinQRCancelPromise;
    if (isWhatsApp && state.whatsappQRStartPromise) await state.whatsappQRStartPromise.catch(()=>null);
    if (isWhatsApp && state.whatsappQRCancelPromise) await state.whatsappQRCancelPromise;
    const endpoint = isWeixin || isWhatsApp
      ? `/api/v1/openclaw/channels/${encodeURIComponent(channel)}/login`
      : `/api/v1/openclaw/channels/${encodeURIComponent(channel)}/qr/start`;
    const payload = { account: String(options.account || formText('channelAccount') || 'default').trim() };
    if (isWhatsApp) payload.force = Boolean(options.force);
    // WeChat's login endpoint has a strict schema and does not accept the
    // Feishu-only region/domain field.
    if (!isWeixin && !isWhatsApp) payload.domain = document.getElementById('channelDomain')?.value || 'feishu';
    const request = apiFetch(endpoint,{method:'POST',body:JSON.stringify(payload)});
    if (isWeixin) state.weixinQRStartPromise = request;
    if (isWhatsApp) state.whatsappQRStartPromise = request;
    let data;
    try {
      data = await request;
    } finally {
      if (isWeixin && state.weixinQRStartPromise === request) state.weixinQRStartPromise = null;
      if (isWhatsApp && state.whatsappQRStartPromise === request) state.whatsappQRStartPromise = null;
    }
    if (!channelQRModalActive(channel, modalToken)) {
      if (isWeixin) await cancelPendingChannelQR('openclaw-weixin', data);
      if (isWhatsApp) await cancelPendingWhatsAppQR(data);
      return;
    }
    state.channelQRStartedAt = Date.now();
    state.channelQR=data;
    renderChannelQRPanel(data);
    if (data.status === 'success') {
      if (!silent) toast(text('通道已绑定','Channel already bound'),channelLocalizedMessage(data.message, '当前通道连接保持不变。', 'The existing channel connection is retained.'),'success');
      await loadOpenClawChannels(true).catch(()=>null);
      await refreshChannelStatus(channel).catch(()=>null);
      return;
    }
    if (!silent) toast(text('二维码已生成','QR code generated'), isWeixin
      ? text('请使用微信扫描并确认登录。','Scan with WeChat and confirm the login.')
      : isWhatsApp ? text('请在 WhatsApp 的“已关联设备”中扫描。','Scan it from WhatsApp Linked Devices.')
      : text('请使用飞书移动端扫描并确认授权。','Use the Feishu mobile app to scan and confirm authorization.'));
    const minimumInterval = channel === 'openclaw-weixin' || channel === 'whatsapp' ? 1 : 3;
    state.channelQRPollTimer=setTimeout(()=>void pollChannelQRCode(channel,data.sessionId,modalToken),Math.max(Number(data.interval||5),minimumInterval)*1000);
  } catch(error) {
    if (!channelQRModalActive(channel, modalToken)) return;
    if (feedback) state.channelQRRefreshError = error.message || text('二维码生成失败。', 'Failed to generate QR code.');
    state.channelQR = { channel, status: 'error', message: error.message };
    if (!silent) toast(text('通道绑定失败','Channel binding failed'),channelLocalizedMessage(error.message),'warning');
    const target=document.getElementById('channelQRPanel');
    if(target)target.innerHTML=`<div class="channel-qr-result error">${icon('triangle-alert')}<span>${text('二维码生成失败：','QR generation failed:')}${escapeHTML(channelLocalizedMessage(error.message))}</span></div>`;
    applyIcons();
	} finally {
		if (weixinRebindButtonLoading) setWeixinRebindButtonLoading(false);
		if (whatsAppBindingButtonLoading) setWhatsAppBindingButtonLoading(false);
  }
}

async function rebindWhatsAppAccount() {
  if (blockChannelOperation('whatsapp')) return;
  const account = formText('whatsappRebindAccount');
  if (!account) {
    toast(text('请选择账号','Select an account'),text('请选择需要重新绑定的 WhatsApp 账号。','Select the WhatsApp account to rebind.'),'warning');
    return;
  }
  const confirmed = window.confirm(text(
    `确认重新绑定 WhatsApp 账号 ${account}？\n当前连接会先退出，现有凭据会被清理，随后需要扫描新的二维码。其他 WhatsApp 账号不受影响。`,
    `Rebind WhatsApp account ${account}?\nThe current connection will be logged out and its credentials cleared before a new QR code is generated. Other WhatsApp accounts are not affected.`,
  ));
  if (!confirmed) return;
  const accountInput = document.getElementById('channelAccount');
  if (accountInput) accountInput.value = account;
  state.channelQR = {
    channel: 'whatsapp', account, status: 'pending',
    message: text('正在安全退出现有账号并准备新的二维码。','Safely logging out the existing account and preparing a new QR code.'),
  };
  renderChannelQRPanel(state.channelQR);
  await saveChannelBinding('whatsapp', { account, force: true });
}

function nextTelegramAccountID(accounts=[]) {
  const configured = new Set(accounts.map(value=>String(value||'').trim()).filter(Boolean));
  if (!configured.size) return 'default';
  let index = configured.size + 1;
  let account = `telegram-${index}`;
  while (configured.has(account)) account = `telegram-${++index}`;
  return account;
}

function renderTelegramAccountControl(mode='existing', selected='') {
  if (!telegramAccountModalActive()) return;
  const context = state.modalContext;
  const accounts = [...new Set((context.accounts||[]).map(value=>String(value||'').trim()).filter(Boolean))];
  const control = document.getElementById('telegramAccountControl');
  const hint = document.getElementById('telegramAccountHint');
  if (!control || !hint) return;
  const existing = mode === 'existing' && accounts.length;
  context.telegramAccountMode = existing ? 'existing' : 'new';
  if (existing) {
    const active = accounts.includes(selected) ? selected : accounts[0];
    control.innerHTML = `<select class="select" id="channelAccount">${accounts.map(id=>`<option value="${escapeAttr(id)}" ${id===active?'selected':''}>${escapeHTML(id)}</option>`).join('')}</select><button type="button" class="button" data-action="start-telegram-new-account">${icon('plus')}${text('添加新账号','Add account')}</button>`;
    hint.textContent = text('默认管理已保存账号；私聊配对不需要再次输入 Bot Token。','Existing accounts are managed by default; direct-message pairing does not require the Bot Token again.');
  } else {
    const account = selected || nextTelegramAccountID(accounts);
    control.innerHTML = `<input class="input" id="channelAccount" value="${escapeAttr(account)}" placeholder="${text('OpenClaw 账号标识','OpenClaw account ID')}">${accounts.length?`<button type="button" class="button" data-action="cancel-telegram-new-account">${icon('arrow-left')}${text('返回已有账号','Back to accounts')}</button>`:''}`;
    hint.textContent = text('填写新账号标识和 Bot Token，保存后继续完成连接与私聊配对。','Enter a new account ID and Bot Token, then continue through connection and direct-message pairing.');
  }
  const tokenInput = document.getElementById('channelToken');
  if (tokenInput) tokenInput.placeholder = existing ? text('更新 Token 时填写','Enter only to update the token') : '123456:ABC...';
  const tokenHint = document.getElementById('telegramTokenHint');
  if (tokenHint) tokenHint.textContent = existing
    ? text('当前账号已保存。只有更换 Bot Token 时才需要重新填写；私聊配对不需要重复输入 Token。','This account is already saved. Enter a Bot Token only when replacing it; direct-message pairing does not require the token again.')
    : text('从 BotFather 获取。保存后系统会连接 Bot，并继续等待首次私聊配对。','Get this from BotFather. After saving, the app connects the bot and continues waiting for the first direct-message pairing.');
  const saveButton = document.querySelector('#modalFooter [data-action="save-channel-account"][data-channel="telegram"]');
  if (saveButton && saveButton.getAttribute('aria-busy') !== 'true') saveButton.innerHTML = `${icon('save')}${existing?text('更新 Bot Token','Update Bot Token'):text('保存并继续配对','Save and continue pairing')}`;
  applyIcons();
}

function syncTelegramPairingAccounts(selected='') {
  if (!telegramAccountModalActive()) return;
  const select = document.getElementById('telegramPairingAccount');
  if (!select) return;
  const accounts = [...new Set((state.modalContext.accounts||[]).map(value=>String(value||'').trim()).filter(Boolean))];
  const active = accounts.includes(selected) ? selected : accounts[0] || selected || 'default';
  select.innerHTML = (accounts.length?accounts:[active]).map(id=>`<option value="${escapeAttr(id)}" ${id===active?'selected':''}>${escapeHTML(id)}</option>`).join('');
  select.disabled = accounts.length === 0;
  const refreshButton = document.getElementById('telegramPairingRefresh');
  if (refreshButton) refreshButton.disabled = accounts.length === 0;
}

function startTelegramNewAccount() {
  if (!telegramAccountModalActive()) return;
  stopTelegramPairingPoll();
  const account = nextTelegramAccountID(state.modalContext.accounts||[]);
  state.modalContext.suggestedAccount = account;
  renderTelegramAccountControl('new', account);
  const tokenInput = document.getElementById('channelToken');
  if (tokenInput) { tokenInput.value = ''; tokenInput.placeholder = '123456:ABC...'; tokenInput.focus(); }
  const pairingAccount = document.getElementById('telegramPairingAccount');
  if (pairingAccount) pairingAccount.disabled = true;
  const refreshButton = document.getElementById('telegramPairingRefresh');
  if (refreshButton) refreshButton.disabled = true;
  const panel = document.getElementById('telegramPairingPanel');
  if (panel) panel.innerHTML = `<div class="channel-inline-status">${icon('info')}<span>${text('请先保存新账号的 Bot Token，连接成功后再完成私聊配对。','Save the new account Bot Token first, then complete direct-message pairing after it connects.')}</span></div>`;
  applyIcons();
}

function cancelTelegramNewAccount() {
  if (!telegramAccountModalActive()) return;
  const account = state.modalContext.accounts?.[0] || 'default';
  renderTelegramAccountControl('existing', account);
  syncTelegramPairingAccounts(account);
  startTelegramPairingPoll(account);
}

function registerTelegramAccount(account) {
  if (!telegramAccountModalActive()) return;
  const accounts = [...new Set([...(state.modalContext.accounts||[]), account].map(value=>String(value||'').trim()).filter(Boolean))];
  state.modalContext.accounts = accounts;
  state.modalContext.suggestedAccount = nextTelegramAccountID(accounts);
  renderTelegramAccountControl('existing', account);
  syncTelegramPairingAccounts(account);
}

async function saveChannelAccount(channel) {
  if (blockChannelOperation(channel)) return;
  const telegram = channel === 'telegram';
  if (isChannelActionLoading(channel, 'save')) return;
  const token = formText('channelToken');
  if (telegram && !token) {
    const managingExisting = state.modalContext?.telegramAccountMode === 'existing';
    toast(managingExisting?text('无需重复保存','No update needed'):text('请输入 Bot Token','Enter the Bot Token'),managingExisting?text('当前账号已保存。直接在下方完成私聊配对；只有更换 Token 时才需要点击更新。','This account is already saved. Complete direct-message pairing below; update only when replacing the token.'):text('保存 Telegram 配置前需要填写 BotFather 提供的 Token。','Enter the token provided by BotFather before saving Telegram configuration.'),'warning');
    document.getElementById('channelToken')?.focus();
    return;
  }
  if (channel === 'wecom' && (!token || !formText('channelSecret'))) {
    toast(text('配置不完整','Incomplete configuration'), text('企业微信需要填写 Bot ID 和 Secret。','WeCom requires both Bot ID and Secret.'), 'warning');
    document.getElementById(!token ? 'channelToken' : 'channelSecret')?.focus();
    return;
  }
  setChannelActionLoading(channel, 'save', text('正在保存并检查通道连接','Saving and checking the channel connection'));
  setChannelSaveButtonLoading(channel, true);
  if (channel === 'wecom') {
    renderChannelAccountSaveStatus(
      'pending',
      text('正在验证企业微信连接', 'Validating WeCom connection'),
      text('正在保存配置并等待企业微信完成认证，请勿关闭此窗口。', 'Saving the configuration and waiting for WeCom authentication. Do not close this window.'),
    );
  }
  try {
    const body = { account: formText('channelAccount') || 'default' };
    if (channel === 'a2a') {
      const peer = formText('channelPeer');
      const token = formText('channelPeerToken');
      if (!peer || !token) { toast(text('配置不完整','Incomplete configuration'), text('A2A 需要 Peer ID 和 Inbound Token。','A2A requires a peer ID and inbound token.'), 'warning'); return; }
      const peerConfig = { token };
      const peerUrl = formText('channelPeerUrl'), outboundToken = formText('channelPeerOutboundToken'), advertisedUrl = formText('channelAdvertisedUrl');
      if (peerUrl) peerConfig.url = peerUrl;
      if (outboundToken) peerConfig.outboundToken = outboundToken;
      body.config = { enabled: true, peers: { [peer]: peerConfig } };
      if (advertisedUrl) body.config.advertisedUrl = advertisedUrl;
    } else if (channel === 'reef') {
      const handle = formText('channelHandle'), email = formText('channelEmail');
      if (!handle || !email) { toast(text('配置不完整','Incomplete configuration'), text('Reef 需要 Handle 和 Email。','Reef requires a handle and email.'), 'warning'); return; }
      body.config = { enabled: true, relayUrl: formText('channelRelayUrl') || 'https://reefwire.ai', handle, email, requestPolicy: formText('channelRequestPolicy') || 'code-only', guard: { provider: formText('channelGuardProvider') || 'openai', pinnedModel: formText('channelGuardModel') || 'gpt-5.6-terra', apiKeyEnv: formText('channelGuardEnv') || 'REEF_GUARD_OPENAI_KEY', policyVersion: formText('channelGuardPolicy') || 'reef-v1', timeoutMs: Number(formText('channelGuardTimeout') || 30000) } };
    } else {
      body.token = token;
      if (channel !== 'telegram') body.secret = formText('channelSecret');
    }
    const data = await apiFetch(`/api/v1/openclaw/channels/${encodeURIComponent(channel)}`, {method:'POST', body:JSON.stringify({
      ...body,
    })});
    if (telegram) {
      const tokenInput = document.getElementById('channelToken');
      if (tokenInput) tokenInput.value = '';
      registerTelegramAccount(body.account);
      renderTelegramConnectionState('connecting', text('配置已保存，正在等待 Telegram long polling 连接。','Configuration saved. Waiting for the Telegram long-polling connection.'));
    }
    await loadOpenClawChannels(true);
    if (telegram) {
      let status = {};
      try { status = await refreshChannelStatus(channel); } catch (_) {}
      if (data.ready || status.connected || status.running) {
        renderTelegramConnectionState('connected', text('Telegram Bot 已连接。','The Telegram bot is connected.'));
      } else {
        renderTelegramConnectionState('pending', text('配置已保存，Telegram 正在后台连接。无需重复保存 Token；连接异常时可点击“重新连接”。','Configuration saved. Telegram is connecting in the background. Do not save the token again; use “Reconnect” if it reports an error.'));
        startTelegramPairingPoll(body.account);
        toast(text('Telegram 配置已保存','Telegram configuration saved'),text('正在后台连接。连接成功后，请向 Bot 发送 /start，本弹窗会自动检查配对请求。','Connecting in the background. Once connected, send /start to the bot; this dialog will check for the pairing request automatically.'),'success');
        return;
      }
    } else if (channel === 'wecom') {
      // The save response is authoritative. A status refresh during Gateway
      // startup must not turn persisted configuration into a failed save.
      try { await refreshChannelStatus(channel); } catch (_) {}
    } else {
      await refreshChannelStatus(channel);
    }
    if (channel === 'wecom') {
      if (data.connectionConflict) {
        renderChannelAccountSaveStatus(
          'error',
          text('企业微信连接被占用', 'WeCom connection is already in use'),
          channelLocalizedMessage(data.message),
        );
        toast(text('企业微信连接被占用', 'WeCom connection is already in use'), channelLocalizedMessage(data.message), 'warning');
        return;
      }
      if (!data.ready) {
        renderChannelAccountSaveStatus(
          'pending',
          text('企业微信配置已保存，连接待确认', 'WeCom configuration saved; connection pending'),
          text('OpenClaw 尚未确认账号连接。配置已保留，无需重复保存；请稍后查看通道状态，若仍未连接，请检查网络和 Bot ID、Secret。', 'OpenClaw has not confirmed the account connection. Configuration is retained; do not save it again. Check channel status shortly. If it remains disconnected, check the network, Bot ID and Secret.'),
        );
        toast(text('企业微信配置已保存', 'WeCom configuration saved'), text('连接尚未确认，请稍后查看通道状态。', 'Connection is not yet confirmed. Check channel status shortly.'), 'warning');
        return;
      }
      renderChannelAccountSaveStatus(
        'success',
        text('企业微信绑定成功', 'WeCom binding successful'),
        text('通道已连接，可以开始收发消息。', 'The channel is connected and ready to send and receive messages.'),
      );
    }
    if (telegram) startTelegramPairingPoll(body.account);
    toast(text('通道配置已保存','Channel configuration saved'), telegram ? text('Telegram Bot 已连接。请向 Bot 发送私聊消息，本弹窗会自动检查配对请求。','The Telegram bot is connected. Send it a direct message; this dialog will detect the pairing request automatically.') : channel === 'wecom' ? text('企业微信通道已连接，可以开始收发消息。', 'The WeCom channel is connected and ready to send and receive messages.') : channelLocalizedMessage(data.message, 'OpenClaw 通道配置已更新。', 'OpenClaw channel configuration was updated.'), 'success');
  } catch(error) {
    if (telegram) renderTelegramConnectionState('error', channelLocalizedMessage(error.message));
    if (channel === 'wecom') renderChannelAccountSaveStatus('error', text('企业微信绑定失败', 'WeCom binding failed'), channelLocalizedMessage(error.message));
    toast(text('通道配置失败','Channel configuration failed'), channelLocalizedMessage(error.message), 'warning');
  } finally {
    if (channel === 'wecom') await loadOpenClawChannels(true).catch(()=>null);
    clearChannelActionLoading(channel, 'save');
    setChannelSaveButtonLoading(channel, false);
  }
}

function renderChannelAccountSaveStatus(status, title, message) {
  const panel = document.getElementById('channelAccountSaveStatus');
  if (!panel) return;
  panel.hidden = false;
  panel.className = `channel-account-save-status ${status}`;
  const statusIcon = status === 'success' ? 'check-circle-2' : status === 'pending' ? 'loader-circle' : 'triangle-alert';
  panel.innerHTML = `${icon(statusIcon)}<span><strong>${escapeHTML(title)}</strong><small>${escapeHTML(message)}</small></span>`;
  applyIcons();
  panel.scrollIntoView({ block: 'nearest', behavior: 'smooth' });
}

function telegramAccountModalActive() {
  return state.modalContext?.kind === 'channel-account'
    && state.modalContext.channel === 'telegram'
    && !document.getElementById('modalBackdrop')?.hidden;
}

function setChannelSaveButtonLoading(channel, pending) {
  const button = document.querySelector(`#modalFooter [data-action="save-channel-account"][data-channel="${channel}"]`);
  if (!button) return;
  const lockingWeComDialog = channel === 'wecom' && pending;
  document.querySelectorAll('#modal [data-action="close-modal"]').forEach(close => {
    close.disabled = lockingWeComDialog;
    close.setAttribute('aria-disabled', lockingWeComDialog ? 'true' : 'false');
  });
  button.disabled = pending;
  button.setAttribute('aria-busy', pending ? 'true' : 'false');
  button.innerHTML = pending
    ? `${icon('loader-circle')}${text('保存并连接中','Saving and connecting')}`
    : `${icon('save')}${channel==='telegram'?(state.modalContext?.telegramAccountMode==='existing'?text('更新 Bot Token','Update Bot Token'):text('保存并继续配对','Save and continue pairing')):text('保存配置','Save configuration')}`;
  applyIcons();
}

function renderTelegramConnectionState(status, message) {
  if (!telegramAccountModalActive()) return;
  const panel = document.getElementById('telegramConnectionPanel');
  const label = document.getElementById('telegramConnectionLabel');
  if (!panel || !label) return;
  const connected = status === 'connected';
  const failed = status === 'error';
  label.textContent = connected ? text('已连接','Connected') : failed ? text('连接异常','Connection error') : text('连接中','Connecting');
  panel.className = `channel-inline-status ${connected?'success':failed?'error':'pending'}`;
  panel.innerHTML = `${icon(connected?'check-circle-2':failed?'triangle-alert':'loader-circle')}<span>${escapeHTML(channelLocalizedMessage(message))}</span>`;
  const reconnect = document.getElementById('telegramReconnect');
  if (reconnect) {
    reconnect.disabled = failed === false || isChannelActionLoading('telegram', 'reconnect');
    reconnect.setAttribute('aria-busy', isChannelActionLoading('telegram', 'reconnect') ? 'true' : 'false');
    reconnect.innerHTML = isChannelActionLoading('telegram', 'reconnect')
      ? `${icon('loader-circle')}${text('连接中','Connecting')}`
      : `${icon('refresh-cw')}${text('重新连接','Reconnect')}`;
  }
  applyIcons();
}

async function reconnectTelegram() {
  if (!telegramAccountModalActive() || isChannelActionLoading('telegram', 'reconnect')) return;
  const account = formText('telegramPairingAccount') || formText('channelAccount') || 'default';
  setChannelActionLoading('telegram', 'reconnect', text('正在重新连接 Telegram', 'Reconnecting Telegram'));
  renderTelegramConnectionState('connecting', text('正在重新连接 Telegram Bot，请稍候。', 'Reconnecting the Telegram bot. Please wait.'));
  try {
    const data = await apiFetch('/api/v1/openclaw/channels/telegram/reconnect', {method:'POST', body:JSON.stringify({account})});
    const status = await refreshChannelStatus('telegram').catch(()=>({}));
    if (data.ready || status.connected || status.running) {
      renderTelegramConnectionState('connected', text('Telegram Bot 已连接。请向 Bot 发送 /start。', 'Telegram bot connected. Send /start to the bot.'));
      startTelegramPairingPoll(account);
      toast(text('Telegram 已重新连接','Telegram reconnected'), text('现在可以在 Telegram 中向 Bot 发送 /start 完成私聊配对。','Send /start to the bot in Telegram to complete direct-message pairing.'), 'success');
    } else {
      renderTelegramConnectionState('pending', channelLocalizedMessage(status.lastError || data.message, '配置已保存，但 Telegram 尚未确认连接。请检查网络或代理后稍后重试。', 'The configuration is saved, but Telegram has not confirmed the connection. Check the network or proxy and retry later.'));
      startTelegramPairingPoll(account);
    }
  } catch (error) {
    renderTelegramConnectionState('error', channelLocalizedMessage(error.message));
    toast(text('Telegram 重连失败','Telegram reconnect failed'), channelLocalizedMessage(error.message), 'warning');
  } finally {
    clearChannelActionLoading('telegram', 'reconnect');
    const reconnect = document.getElementById('telegramReconnect');
    if (reconnect) {
      reconnect.disabled = false;
      reconnect.setAttribute('aria-busy', 'false');
      reconnect.innerHTML = `${icon('refresh-cw')}${text('重新连接','Reconnect')}`;
      applyIcons();
    }
  }
}

function renderTelegramPairingRequests(requests=[], options={}) {
  const panel = document.getElementById('telegramPairingPanel');
  if (!panel || !telegramAccountModalActive()) return;
  const approved = Array.isArray(options.approved) ? options.approved : [];
  const requestOptions = requests.map(request=>`<option value="${escapeAttr(request.code||'')}">${escapeHTML(request.id||text('未知用户','Unknown user'))}</option>`).join('');
  const summary = requests.length
    ? `${icon('info')}<span>${text(`发现 ${requests.length} 个待批准请求，可直接选择或输入配对码。`,`Found ${requests.length} pending request(s). Select or enter a pairing code.`)}</span>`
    : approved.length
      ? `${icon('check-circle-2')}<span>${text(`已有 ${approved.length} 个用户完成私聊配对。新用户私聊后会继续显示待批准请求。`,`There are ${approved.length} approved direct-message user(s). New requests will appear after another user messages the bot.`)}</span>`
    : options.watching
      ? `${icon('loader-circle')}<span>${text('正在自动等待私聊配对请求。请向 Bot 发送一条私聊消息，无需关闭弹窗。','Waiting automatically for a direct-message pairing request. Send the bot a direct message and keep this dialog open.')}</span>`
    : `${icon('send')}<span>${text('Telegram Bot 已连接。请打开 Bot 发送 /start（或任意私聊消息），几秒后点击“立即检查”获取 8 位配对码。','Telegram bot is connected. Open the bot and send /start (or any direct message), then click “Check now” after a few seconds to receive the 8-character pairing code.')}</span>`;
  const approvedList = approved.length ? `<div class="telegram-approved-list"><span>${text('已批准用户','Approved users')}</span>${approved.map(sender=>`<span class="badge neutral">${escapeHTML(sender)}</span>`).join('')}</div>` : '';
  panel.innerHTML = `<div class="channel-inline-status ${approved.length&&!requests.length?'success':''}">${summary}</div>${approvedList}<div class="telegram-pairing-control"><input class="input" id="telegramPairingCode" list="telegramPairingCodes" maxlength="8" autocomplete="off" value="${escapeAttr(requests[0]?.code||'')}" placeholder="${text('8 位配对码','8-character pairing code')}" aria-label="${text('待批准配对码','Pending pairing code')}"><datalist id="telegramPairingCodes">${requestOptions}</datalist><button type="button" class="button primary" data-action="approve-telegram-pairing">${icon('shield-check')}${text('批准配对','Approve pairing')}</button></div>`;
  applyIcons();
}

function renderTelegramPairingUnavailable(message) {
  const panel = document.getElementById('telegramPairingPanel');
  if (!panel || !telegramAccountModalActive()) return;
  const reconnect = document.getElementById('telegramReconnect');
  panel.innerHTML = `<div class="channel-inline-status error">${icon('triangle-alert')}<span>${escapeHTML(channelLocalizedMessage(message, 'Telegram Bot 当前未连接，无法接收 /start。请检查网络、代理或 Gateway 状态，然后点击“重新连接”。', 'The Telegram bot is not connected and cannot receive /start. Check the network, proxy, or Gateway, then click “Reconnect”.'))}</span></div>`;
  if (reconnect) reconnect.disabled = false;
  applyIcons();
}

async function refreshTelegramPairing(options={}) {
  const silent = Boolean(options.silent);
  const feedback = Boolean(options.feedback);
  if (feedback) state.telegramPairingRefreshError = '';
  if (!telegramAccountModalActive() || state.telegramPairingPollInFlight || (!silent && isChannelActionLoading('telegram', 'pairing-list'))) {
    if (feedback) state.telegramPairingRefreshError = text('无法读取 Telegram 配对状态。', 'Unable to read Telegram pairing status.');
    return null;
  }
  if (state.modalContext.telegramAccountMode === 'new' && !state.modalContext.accounts?.includes(formText('channelAccount'))) {
    if (feedback) state.telegramPairingRefreshError = text('请先保存账号。', 'Save the account first.');
    if (!silent) toast(text('请先保存账号','Save the account first'),text('新 Telegram 账号保存并连接后才能检查私聊配对请求。','Save and connect the new Telegram account before checking direct-message pairing requests.'),'warning');
    return null;
  }
  const account = String(options.account || formText('telegramPairingAccount') || formText('channelAccount') || 'default').trim();
  if (!silent) setChannelActionLoading('telegram', 'pairing-list', text('正在读取 Telegram 配对请求','Loading Telegram pairing requests'));
  state.telegramPairingPollInFlight = true;
  const panel = document.getElementById('telegramPairingPanel');
  if (!silent && panel) { panel.innerHTML = `<div class="channel-inline-status pending">${icon('loader-circle')}<span>${text('正在读取待批准请求...','Loading pending requests...')}</span></div>`; applyIcons(); }
  try {
    const data = await apiFetch(`/api/v1/openclaw/channels/telegram/pairing?account=${encodeURIComponent(account)}`);
    const requests = Array.isArray(data.requests) ? data.requests : [];
    if (options.generation && options.generation !== state.telegramPairingPollGeneration) return null;
    const status = data.status || {};
    if (data.status && !status.connected && !status.running) {
      if (feedback) state.telegramPairingRefreshError = status.lastError || status.message || text('Telegram Bot 尚未连接。', 'The Telegram bot is not connected.');
      renderTelegramPairingUnavailable(status.lastError || status.message);
      return null;
    }
    renderTelegramPairingRequests(requests, {approved: Array.isArray(data.approved)?data.approved:[], watching: Boolean(state.telegramPairingPollDeadline && Date.now() < state.telegramPairingPollDeadline)});
    return requests;
  } catch (error) {
    if (feedback) state.telegramPairingRefreshError = error.message || text('读取 Telegram 配对状态失败。', 'Failed to read Telegram pairing status.');
    if (!silent && panel && telegramAccountModalActive()) panel.innerHTML = `<div class="channel-inline-status error">${icon('triangle-alert')}<span>${escapeHTML(channelLocalizedMessage(error.message))}</span></div>`;
    applyIcons();
    return null;
  } finally {
    state.telegramPairingPollInFlight = false;
    if (!silent) clearChannelActionLoading('telegram', 'pairing-list');
  }
}

function stopTelegramPairingPoll() {
  if (state.telegramPairingPollTimer) clearTimeout(state.telegramPairingPollTimer);
  state.telegramPairingPollTimer = null;
  state.telegramPairingPollDeadline = 0;
  state.telegramPairingPollAccount = '';
  state.telegramPairingPollGeneration += 1;
}

function startTelegramPairingPoll(account) {
  if (!telegramAccountModalActive()) return;
  stopTelegramPairingPoll();
  account = String(account||'default').trim() || 'default';
  state.telegramPairingPollAccount = account;
  state.telegramPairingPollDeadline = Date.now() + 3 * 60 * 1000;
  const generation = state.telegramPairingPollGeneration;
  const poll = async () => {
    if (!telegramAccountModalActive() || generation !== state.telegramPairingPollGeneration || state.telegramPairingPollAccount !== account) return;
    if (Date.now() >= state.telegramPairingPollDeadline) {
      stopTelegramPairingPoll();
      renderTelegramPairingRequests([]);
      return;
    }
    const requests = await refreshTelegramPairing({silent:true, account, generation});
    if (generation !== state.telegramPairingPollGeneration || state.telegramPairingPollAccount !== account) return;
    if (Array.isArray(requests) && requests.length) {
      stopTelegramPairingPoll();
      renderTelegramPairingRequests(requests);
      return;
    }
    const delay = requests === null ? 15000 : 8000;
    state.telegramPairingPollTimer = setTimeout(poll, delay);
  };
  renderTelegramPairingRequests([], {watching:true});
  void poll();
}

function renderTelegramPairingSuccess(account) {
  const panel = document.getElementById('telegramPairingPanel');
  if (!panel || !telegramAccountModalActive()) return;
  panel.innerHTML = `<div class="channel-inline-status success">${icon('check-circle-2')}<span>${text(`账号 ${account} 的私聊配对已成功，现在可以通过 Telegram 使用 OpenClaw。`,`Direct-message pairing for ${account} succeeded. OpenClaw can now be used through Telegram.`)}</span></div>`;
  applyIcons();
}

async function approveTelegramPairing() {
  if (!telegramAccountModalActive() || isChannelActionLoading('telegram', 'pairing-approve')) return;
  const account = formText('telegramPairingAccount') || formText('channelAccount') || 'default';
  const code = formText('telegramPairingCode').toUpperCase();
  if (!/^[A-HJ-NP-Z2-9]{8}$/.test(code)) {
    toast(text('配对码无效','Invalid pairing code'),text('请选择 OpenClaw 返回的 8 位配对码。','Select the 8-character pairing code returned by OpenClaw.'),'warning');
    return;
  }
  setChannelActionLoading('telegram', 'pairing-approve', text('正在批准 Telegram 私聊配对','Approving Telegram direct-message pairing'));
  const button = document.querySelector('[data-action="approve-telegram-pairing"]');
  if (button) { button.disabled = true; button.innerHTML = `${icon('loader-circle')}${text('批准中','Approving')}`; applyIcons(); }
  try {
    await apiFetch('/api/v1/openclaw/channels/telegram/pairing/approve', {method:'POST', body:JSON.stringify({account, code})});
    stopTelegramPairingPoll();
    renderTelegramPairingSuccess(account);
    toast(text('Telegram 配对已批准','Telegram pairing approved'),text('该用户现在可以通过机器人接收回复。','The user can now receive replies from the bot.'),'success');
  } catch (error) {
    toast(text('Telegram 配对失败','Telegram pairing failed'),channelLocalizedMessage(error.message),'warning');
  } finally {
    clearChannelActionLoading('telegram', 'pairing-approve');
  }
}

async function loginChannel(channel) {
  if (blockChannelOperation(channel)) return;
  if (isChannelActionLoading(channel, 'bind')) return;
  setChannelActionLoading(channel, 'bind', text('正在调用 OpenClaw 通道登录流程','Calling the OpenClaw channel login flow'));
  const panel=document.getElementById('channelLoginPanel');
  if(panel){panel.innerHTML=`<div class="channel-qr-empty">${icon('loader-circle')}<strong>${text('正在请求 OpenClaw 登录绑定','Requesting OpenClaw login binding')}</strong><span>${text('如果该通道需要扫码或网页确认，成功返回后会在这里展示提示。','If the channel needs QR or web confirmation, the prompt will appear here after success.')}</span></div>`;applyIcons();}
  try {
    const data = await apiFetch(`/api/v1/openclaw/channels/${encodeURIComponent(channel)}/login`, {method:'POST', body:JSON.stringify({account:formText('channelAccount')||'default'})});
    if(panel)panel.innerHTML=renderChannelLoginResult(data);
    toast(text('通道登录请求已提交', 'Channel login request submitted'), channelLocalizedMessage(data.message, '请按 OpenClaw 返回的提示完成登录。', 'Follow the OpenClaw prompt to complete login.'), 'success');
    await loadOpenClawChannels(true);
    await refreshChannelStatus(channel);
  } catch(error) {
    if(panel){panel.innerHTML=`<div class="channel-qr-result error">${icon('triangle-alert')}<span>${escapeHTML(error.message)}</span></div>`;applyIcons();}
    toast(text('通道登录失败', 'Channel login failed'), channelLocalizedMessage(error.message), 'warning');
  } finally {
    clearChannelActionLoading(channel, 'bind');
  }
}

function renderChannelLoginResult(data={}) {
  const rawOutput = String(data.output || data.message || text('OpenClaw 已接收登录请求，请按通道要求完成授权。', 'OpenClaw received the login request; complete authorization as required by the channel.')).trim();
  const output = localizedChannelOutput(rawOutput, data.channel);
  const url = output.match(/https?:\/\/[^\s)）]+/)?.[0] || '';
  return `<div class="channel-qr-content"><div class="channel-qr-meta"><strong>${text('OpenClaw 登录提示', 'OpenClaw login prompt')}</strong><span>${text('账号', 'Account')}: ${escapeHTML(data.account||'default')}</span>${url?`<a class="button small" href="${escapeAttr(url)}" target="_blank" rel="noopener">${icon('external-link')}${text('打开授权地址', 'Open authorization URL')}</a>`:''}</div><pre class="channel-login-output">${escapeHTML(output)}</pre></div>`;
}

function localizedChannelOutput(value, channel = '') {
  const raw = String(value || '').trim();
  if (state.lang !== 'en' || !raw) return raw;
  // Keep URLs, QR blocks and diagnostics intact while translating the
  // human-facing lines emitted by OpenClaw's WeChat/Feishu login flows.
  const mappings = [
    ['正在启动...', 'Starting...'],
    ['用手机微信扫描以下二维码，以继续连接：', 'Scan the QR code below with WeChat to continue:'],
    ['若二维码未能显示或无法使用，你可以访问以下链接以继续：', 'If the QR code is not displayed or cannot be used, open the following link to continue:'],
    ['正在等待操作...', 'Waiting for confirmation...'],
    ['微信登录失败', 'WeChat login failed'],
    ['微信已绑定，OpenClaw 配置已更新', 'WeChat is bound and the OpenClaw configuration was updated'],
    ['微信已绑定，OpenClaw 账号连接已就绪', 'WeChat is bound and the OpenClaw account connection is ready'],
    ['飞书已绑定，OpenClaw 配置和网关已更新', 'Feishu is bound and the OpenClaw configuration and gateway were updated'],
    ['飞书已绑定，OpenClaw 账号连接已就绪', 'Feishu is bound and the OpenClaw account connection is ready'],
    ['请使用飞书移动端扫描二维码并确认授权', 'Use the Feishu mobile app to scan the QR code and confirm authorization'],
    ['Use the Feishu mobile app to scan二维码并确认授权。', 'Use the Feishu mobile app to scan the QR code and confirm authorization.'],
    ['Use the Feishu mobile app to scan二维码并确认授权', 'Use the Feishu mobile app to scan the QR code and confirm authorization'],
    ['等待飞书扫码确认', 'Waiting for Feishu scan confirmation'],
    ['飞书授权已确认，正在写入 OpenClaw 配置', 'Feishu authorization confirmed. Writing the OpenClaw configuration'],
    ['飞书配置已写入，正在重启 OpenClaw 网关', 'Feishu configuration was written. Restarting the OpenClaw gateway'],
    ['飞书配置已写入，正在启动账号连接', 'The Feishu configuration was written. Starting the account connection'],
    ['OpenClaw 正在等待飞书账号连接就绪', 'OpenClaw is waiting for the Feishu account connection to become ready'],
    ['OpenClaw 网关已重启，正在等待飞书账号连接就绪', 'The OpenClaw gateway restarted. Waiting for the Feishu account connection to become ready'],
    ['二维码已过期，请重新生成', 'The QR code expired. Generate a new one.'],
    ['请使用微信扫描二维码确认登录', 'Scan the QR code with WeChat to confirm login'],
    ['请使用微信扫描下方二维码并确认登录。', 'Scan the QR code below with WeChat and confirm login.'],
    ['二维码已过期，请重新生成', 'The QR code expired. Generate a new one.'],
  ];
  let translated = raw;
  for (const [zh, en] of mappings) translated = translated.split(zh).join(en);
  return translated.replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]/g, '').trim();
}

function installChannel(channel) {
  if (blockChannelOperation(channel, { requireEnabled: false })) return;
  if (isChannelActionLoading(channel, 'install')) return;
  const info = (state.openClawChannels||[]).find(item=>item.id===channel);
  const packageSpec = info?.installSpec || '';
  if (packageSpec && String(info?.origin || '') !== 'bundled') {
    openModal({
      title: text(`安装 ${localizedChannelName(info||{id:channel})} 通道`,`Install ${localizedChannelName(info||{id:channel})} channel`),
      eyebrow: `OpenClaw / ${channel}`,
      body: `<div class="form-field"><label>${text('OpenClaw 6.8 官方安装包','Official OpenClaw 6.8 package')}</label><div class="input readonly-field">${escapeHTML(packageSpec)}</div><small>${text('安装包由随包 OpenClaw 官方目录固定提供。安装完成后会自动复核目标通道、插件 ID 和启用状态。','The package is pinned to the bundled OpenClaw catalog. The target channel, plugin ID and enabled state are verified after installation.')}</small></div>`,
      footer: `<button class="button" data-action="close-modal">${text('取消','Cancel')}</button><button class="button primary" data-action="confirm-channel-install" data-channel="${escapeAttr(channel)}">${icon('package-plus')}${text('安装并复核','Install and verify')}</button>`,
    });
    return;
  }
  openModal({
    title: text(`启用 ${localizedChannelName(info||{id:channel})} 通道`,`Enable ${localizedChannelName(info||{id:channel})} channel`),
    eyebrow: `OpenClaw / ${channel}`,
      body: `<p>${text('这是随包 OpenClaw 6.8 的内置通道。A100 只会调用 OpenClaw 启用或停用并复核，不会安装其他插件。','This channel is bundled with OpenClaw 6.8. A100 will only ask OpenClaw to enable or disable and verify it; no plugin is installed.')}</p>`,
    footer: `<button class="button" data-action="close-modal">${text('取消','Cancel')}</button><button class="button primary" data-action="confirm-channel-install" data-channel="${escapeAttr(channel)}">${icon('power')}${text('启用并复核','Enable and verify')}</button>`,
  });
}

async function executeChannelInstall(channel, packageSpec, triggerButton) {
  if (blockChannelOperation(channel, { requireEnabled: false })) return;
  if (isChannelActionLoading(channel, 'install')) return;
  setChannelActionLoading(channel, 'install', text('正在安装并复核 OpenClaw 通道插件','Installing and verifying the OpenClaw channel plugin'));
  if (triggerButton) {
    triggerButton.disabled = true;
    triggerButton.innerHTML = `${icon('loader-circle')}${text('安装中','Installing')}`;
    applyIcons();
  }
  try {
    const data = await apiFetch(`/api/v1/openclaw/channels/${encodeURIComponent(channel)}/install`, {method:'POST', body:JSON.stringify({packageSpec})});
    // Reflect the verified install response immediately. A subsequent catalog
    // read may take longer while OpenClaw reloads extensions, so users still
    // get a usable "configure/bind" action as soon as installation succeeds.
    const installedAt = new Date().toISOString();
    state.openClawChannels = (state.openClawChannels || []).map(item => item.id === channel ? {
      ...item,
      installed: true,
      enabled: data.enabled !== false,
      origin: data.origin || item.origin || 'installed',
      pluginId: data.pluginId || item.pluginId,
      status: data.status === 'loaded' || data.enabled !== false ? 'installed' : (data.status || 'installed'),
      installVerifiedAt: installedAt,
    } : item);
    toast(text('通道安装完成','Channel installed'), channelLocalizedMessage(data.message, 'OpenClaw 通道插件已安装并启用。现在可以继续配置绑定。','The OpenClaw channel plugin was installed and enabled. You can configure it now.'), 'success');
    clearChannelActionLoading(channel, 'install');
    closeModal();
    renderPage();
    // Update from OpenClaw in the background. Keep the verified result visible
    // if the CLI catalog is temporarily slower than plugin activation.
    void loadOpenClawChannels(true).then(items => {
      const refreshed = (items || []).find(item => item.id === channel);
      if (refreshed?.installed) renderPage();
    });
  } catch(error) {
    toast(text('通道安装失败','Channel install failed'), error.message, 'warning');
    if (triggerButton) {
      triggerButton.disabled = false;
      triggerButton.innerHTML = `${icon('package-plus')}${text('安装并复核', 'Install and verify')}`;
      applyIcons();
    }
  } finally {
    clearChannelActionLoading(channel, 'install');
  }
}

async function uninstallChannel(channel) {
  const info = (state.openClawChannels||[]).find(item=>item.id===channel);
  const bundled = String(info?.origin || '') === 'bundled';
  if (!window.confirm(text(`确定${bundled ? '停用' : '卸载'} ${localizedChannelName(info||{id:channel})} 通道吗？内置通道会停用，外部通道会从 OpenClaw 插件目录卸载。`, `${bundled ? 'Disable' : 'Uninstall'} the ${localizedChannelName(info||{id:channel})} channel? Bundled channels will be disabled; external plugins will be removed from OpenClaw.`))) return;
  if (isChannelActionLoading(channel, 'uninstall')) return;
  setChannelActionLoading(channel, 'uninstall', text('正在卸载并复核 OpenClaw 通道插件', 'Uninstalling and verifying the OpenClaw channel plugin'));
  try {
    const data = await apiFetch(`/api/v1/openclaw/channels/${encodeURIComponent(channel)}/uninstall`, {method:'POST', body:'{}'});
    toast(text('通道处理完成','Channel updated'), channelLocalizedMessage(data.message, 'OpenClaw 通道状态已更新。','The OpenClaw channel state was updated.'), 'success');
    clearChannelActionLoading(channel, 'uninstall');
    await loadOpenClawChannels(true);
  } catch(error) {
    toast(text('通道卸载失败','Channel uninstall failed'), channelLocalizedMessage(error.message), 'warning');
  } finally {
    clearChannelActionLoading(channel, 'uninstall');
  }
}

async function toggleChannelEnabled(channel) {
  const info = (state.openClawChannels||[]).find(item=>item.id===channel);
  const enabled = !Boolean(info?.enabled);
  // Both transitions change the managed channel lifecycle. Keep this runtime
  // guard aligned with the disabled control in case an old page is clicked.
  if (blockChannelOperation(channel, { requireEnabled: false })) return;
  if (isChannelActionLoading(channel, 'toggle')) return;
  setChannelActionLoading(channel, 'toggle', enabled ? text('正在启用 OpenClaw 内置通道','Enabling bundled OpenClaw channel') : text('正在停用 OpenClaw 内置通道','Disabling bundled OpenClaw channel'));
  try {
    const path = `/api/v1/openclaw/channels/${encodeURIComponent(channel)}/enabled`;
    const request = () => apiFetch(path, {method:'POST', body:JSON.stringify({enabled})});
    try {
      await request();
    } catch (error) {
      // Gateway restarts and slow ARM startup can briefly return a transient
      // readiness/operation error. Retry once after the Gateway has settled;
      // the mutation is idempotent.
	      if (!['OPENCLAW_STARTING', 'OPENCLAW_RESTARTING', 'OPENCLAW_TIMEOUT', 'OPENCLAW_COMMAND_FAILED', 'CHANNEL_OPERATION_BUSY'].includes(error.code)) throw error;
      await new Promise(resolve => window.setTimeout(resolve, 3000));
      await request();
    }
    state.openClawChannels = (state.openClawChannels || []).map(item => item.id === channel ? {
      ...item,
      enabled,
      installed: true,
      status: enabled ? 'bundled' : 'disabled',
      origin: item.origin || 'bundled',
      running: enabled,
    } : item);
    renderPage();
    toast(enabled ? text('通道已启用', 'Channel enabled') : text('通道已停用', 'Channel disabled'), text('OpenClaw 内置通道状态已更新。', 'The bundled OpenClaw channel state was updated.'), 'success');
    await loadOpenClawChannels(true);
  } catch(error) {
    toast(enabled ? text('启用失败', 'Enable failed') : text('停用失败', 'Disable failed'), error.message, 'warning');
  } finally {
    clearChannelActionLoading(channel, 'toggle');
  }
}

async function deleteChannelBinding(channel, account) {
  const info = (state.openClawChannels||[]).find(item=>item.id===channel);
  const targetAccount = String(account || info?.account || 'default').trim();
  if (!window.confirm(text(`确定删除 ${info?.name || channel} 的账号 ${targetAccount} 吗？`, `Delete account ${targetAccount} for ${info?.name || channel}?`))) return;
  try {
    await apiFetch(`/api/v1/openclaw/channels/${encodeURIComponent(channel)}/accounts/${encodeURIComponent(targetAccount)}`, { method: 'DELETE' });
    await loadOpenClawChannels(true);
    renderPage();
    toast(text('绑定已删除', 'Binding deleted'), targetAccount, 'success');
  } catch (error) {
    toast(text('删除绑定失败', 'Failed to delete binding'), error.message, 'warning');
  }
}

function renderSystemSettings() {
  const health = state.systemHealth;
  const rows = [
    [text('运行环境', 'Runtime'),health?.runtime?`${health.runtime.os} / ${health.runtime.archLabel || String(health.runtime.arch || '').replace(/64$/i, '').toUpperCase()}`:text('正在读取', 'Loading'),'cpu',Boolean(health?.runtime)],
  ];
  const renderedRows = rows.map(([name,value,iconName,ok])=>{
    return `<div class="setting-row"><span class="setting-icon">${icon(iconName)}</span><div class="setting-copy"><strong>${name}</strong><span>${escapeHTML(value)}</span></div>${badge(ok?'Active':'Review')}</div>`;
  }).join('');
  const website = String(state.branding?.supportWebsite || '').trim();
  const email = String(state.branding?.supportEmail || '').trim();
  const copyTitle = text('复制', 'Copy');
  const hoverHint = text('悬浮后可复制', 'Hover to copy');
  const websiteRow = website ? `<div class="support-contact" title="${escapeAttr(hoverHint)}"><span>${text('网站','Website')}：</span><a href="${escapeAttr(website)}" target="_blank" rel="noopener">${escapeHTML(website)}</a><button class="table-icon support-copy" data-action="copy-support-contact" data-value="${escapeAttr(website)}" data-label="${text('网站','Website')}" title="${escapeAttr(copyTitle)}" aria-label="${escapeAttr(copyTitle)}">${icon('copy')}</button></div>` : '';
  const emailRow = email ? `<div class="support-contact" title="${escapeAttr(hoverHint)}"><span>${text('邮箱','Email')}：</span><span>${escapeHTML(email)}</span><button class="table-icon support-copy" data-action="copy-support-contact" data-value="${escapeAttr(email)}" data-label="${text('邮箱','Email')}" title="${escapeAttr(copyTitle)}" aria-label="${escapeAttr(copyTitle)}">${icon('copy')}</button></div>` : '';
  const contactRows = `${websiteRow}${emailRow}`;
  return `<section class="panel"><header class="panel-head"><div><h3>⚙️ ${text('系统信息', 'System Info')}</h3><p>${text('查看运行环境信息。', 'View runtime information.')}</p></div>${refreshButton('refresh-openclaw-system',text('刷新','Refresh'))}</header>${renderedRows}<div class="setting-row"><span class="setting-icon">${icon('phone')}</span><div class="setting-copy"><strong>${text('联系我们','Contact us')}</strong>${contactRows}</div></div></section>`;
}

function wirePageSpecific() {
  const sub = document.getElementById('subscriptionToggle');
  if (sub) sub.addEventListener('change', async e => { const previous=state.subscription; state.subscription=e.target.checked; try { const response = await apiFetch('/api/v1/overview/subscription',{method:'PATCH',body:JSON.stringify({enabled:state.subscription})}); if (response?.automation) state.overviewAutomation = response.automation; toast('订阅设置已更新',response?.automationMessage || (state.subscription?`系统将每 ${state.newsFrequency} 更新一次推荐。`:'自动更新已暂停。'), response?.automationSynced === false ? 'warning' : 'success'); } catch(error) { state.subscription=previous; toast('订阅设置失败',error.message,'warning'); } renderPage(); });
  const agentSearch = document.getElementById('agentSearch');
  if (agentSearch) agentSearch.addEventListener('input', e => filterCards('#agentGrid .agent-card', 'agentSearch', e.target.value));
  const customerSearch = document.getElementById('customerSearch');
  if (customerSearch) customerSearch.addEventListener('input', e => { state.customerSearch = e.target.value; renderPage(); requestAnimationFrame(()=>{ const i=document.getElementById('customerSearch'); if(i){i.focus();i.setSelectionRange(i.value.length,i.value.length);} }); });
  const customerType = document.getElementById('customerType');
  if (customerType) customerType.addEventListener('change', e => { state.customerType=e.target.value; renderPage(); });
  const customerCountry = document.getElementById('customerCountry');
  if (customerCountry) customerCountry.addEventListener('change', e => { state.customerCountry=e.target.value; renderPage(); });
  const leadSearch = document.getElementById('leadSearch');
  if (leadSearch) leadSearch.addEventListener('input', e => { state.leadSearch = e.target.value; renderPage(); });
  const leadType = document.getElementById('leadType');
  if (leadType) leadType.addEventListener('change', e => { state.leadType=e.target.value; renderPage(); });
  const leadCountry = document.getElementById('leadCountry');
  if (leadCountry) leadCountry.addEventListener('change', e => { state.leadCountry=e.target.value; renderPage(); });
  const leadStatus = document.getElementById('leadStatus');
  if (leadStatus) leadStatus.addEventListener('change', e => { state.leadStatus=e.target.value; renderPage(); });
  const quoteSearch = document.getElementById('quoteSearch');
  if (quoteSearch) quoteSearch.addEventListener('input', e => { state.quoteSearch=e.target.value; renderPage(); requestAnimationFrame(()=>{ const input=document.getElementById('quoteSearch'); if(input){input.focus();input.setSelectionRange(input.value.length,input.value.length);} }); });
  const quoteStatus = document.getElementById('quoteStatus');
  if (quoteStatus) quoteStatus.addEventListener('change', e => { state.quoteStatus=e.target.value; renderPage(); });
  const orderSearch = document.getElementById('orderSearch');
  if (orderSearch) orderSearch.addEventListener('input', e => { state.orderSearch=e.target.value; renderPage(); requestAnimationFrame(()=>{ const input=document.getElementById('orderSearch'); if(input){input.focus();input.setSelectionRange(input.value.length,input.value.length);} }); });
  const orderStatus = document.getElementById('orderStatus');
  if (orderStatus) orderStatus.addEventListener('change', e => { state.orderStatus=e.target.value; renderPage(); });
  const documentSearch = document.getElementById('documentSearch');
  if (documentSearch) documentSearch.addEventListener('input', e => { state.documentSearch=e.target.value; renderPage(); requestAnimationFrame(()=>{ const input=document.getElementById('documentSearch'); if(input){input.focus();input.setSelectionRange(input.value.length,input.value.length);} }); });
  const documentStatus = document.getElementById('documentStatus');
  if (documentStatus) documentStatus.addEventListener('change', e => { state.documentStatus=e.target.value; renderPage(); });
  const productSearch = document.getElementById('productSearch');
  if (productSearch) productSearch.addEventListener('input', e => { state.productSearch=e.target.value; renderPage(); requestAnimationFrame(()=>{ const input=document.getElementById('productSearch'); if(input){input.focus();input.setSelectionRange(input.value.length,input.value.length);} }); });
  const productCategory = document.getElementById('productCategory');
  if (productCategory) productCategory.addEventListener('change', e => { state.productCategory=e.target.value; renderPage(); });
  const oemQuery = document.getElementById('oemQuery');
  if (oemQuery) oemQuery.addEventListener('input', e => { state.oemQuery = e.target.value; });
  const discoveryCountry = document.getElementById('discoveryCountry');
  if (discoveryCountry) discoveryCountry.addEventListener('change', e => {
    state.discoveryCountry = e.target.value;
    state.discoveryCities = [(discoveryCities[state.discoveryCountry] || [])[0] || ''].filter(Boolean);
    renderPage();
  });
  document.getElementById('discoveryCitiesRow')?.addEventListener('click', e => {
    const btn = e.target.closest('[data-discovery-city]');
    if (!btn) return;
    const city = btn.getAttribute('data-discovery-city');
    state.discoveryCities = state.discoveryCities || [];
    if (state.discoveryCities.includes(city)) {
      state.discoveryCities = state.discoveryCities.filter(c => c !== city);
    } else {
      state.discoveryCities = [...state.discoveryCities, city];
    }
    renderPage();
  });
  document.getElementById('discoveryTypesRow')?.addEventListener('click', e => {
    const btn = e.target.closest('[data-discovery-type]');
    if (!btn) return;
    const type = btn.getAttribute('data-discovery-type');
    state.discoveryTypes = state.discoveryTypes || [];
    if (state.discoveryTypes.includes(type)) {
      state.discoveryTypes = state.discoveryTypes.filter(t => t !== type);
    } else {
      state.discoveryTypes = [...state.discoveryTypes, type];
    }
    renderPage();
  });
  const discoveryShowLimit = document.getElementById('discoveryShowLimit');
  if (discoveryShowLimit) discoveryShowLimit.addEventListener('change', e => {
    const value = Number(e.target.value);
    if (Number.isInteger(value) && value >= 1 && value <= 100) {
      e.target.setCustomValidity('');
      state.discoveryShowLimit = value;
    }
  });
  const supplierSearch = document.getElementById('supplierSearch');
  if (supplierSearch) supplierSearch.addEventListener('input', e => { state.supplierSearch=e.target.value; renderPage(); requestAnimationFrame(()=>{ const input=document.getElementById('supplierSearch'); if(input){input.focus();input.setSelectionRange(input.value.length,input.value.length);} }); });
  const supplierSort = document.getElementById('supplierSort');
  if (supplierSort) supplierSort.addEventListener('change', e => { state.supplierSort=e.target.value; renderPage(); });
  const modelFamilySelect = document.getElementById('modelFamilySelect');
  if (modelFamilySelect) modelFamilySelect.addEventListener('change', updateModelFamilySelection);
  const modelProviderSelect = document.getElementById('modelProviderSelect');
  if (modelProviderSelect) modelProviderSelect.addEventListener('change', updateModelFamilySelection);
  const modelVersionSelect = document.getElementById('modelVersionSelect');
  if (modelVersionSelect) modelVersionSelect.addEventListener('change', updateModelSelection);
  const channelSearch = document.getElementById('channelSearch');
  if (channelSearch) channelSearch.addEventListener('input', e => { state.channelSearch=e.target.value; refreshChannelSearchResults(); });
  const fileSearch = document.getElementById('fileSearch');
  if (fileSearch) fileSearch.addEventListener('input', e => { state.fileSearch=e.target.value; renderPage(); requestAnimationFrame(()=>{ const input=document.getElementById('fileSearch'); if(input){input.focus();input.setSelectionRange(input.value.length,input.value.length);} }); });
  document.querySelectorAll('[data-select-all]').forEach(header => {
    const module = header.dataset.module;
    const visible = [...document.querySelectorAll(`[data-row-select][data-module="${module}"]`)];
    const selectedCount = visible.filter(input => state.selectedRows[module].has(input.dataset.id)).length;
    header.checked = visible.length > 0 && selectedCount === visible.length;
    header.indeterminate = selectedCount > 0 && selectedCount < visible.length;
    header.addEventListener('change', () => {
      visible.forEach(input => header.checked ? state.selectedRows[module].add(input.dataset.id) : state.selectedRows[module].delete(input.dataset.id));
      renderPage();
    });
  });
  document.querySelectorAll('[data-row-select]').forEach(input => input.addEventListener('change', () => {
    const selected = state.selectedRows[input.dataset.module];
    input.checked ? selected.add(input.dataset.id) : selected.delete(input.dataset.id);
    renderPage();
  }));
  applyCustomerColumnVisibility();
}

const customerColumnDefinitions = [
  ['customer','客户'],['type','客户类型'],['country','国家'],['city','城市'],['contact','联系人'],['phone','电话'],['email','邮箱'],['website','网站'],['owner','负责人'],['source','来源'],['orders','订单数'],['total','累计金额'],['rating','评级'],['updated','更新时间'],
];

function openCustomerColumnSettings() {
  openModal({title:'客户列表字段',eyebrow:'显示设置',body:`<div class="filter-row">${customerColumnDefinitions.map(([key,label])=>`<label class="filter-chip ${state.customerVisibleColumns.has(key)?'active':''}"><input type="checkbox" data-customer-column="${key}" ${state.customerVisibleColumns.has(key)?'checked':''}>${label}</label>`).join('')}</div>`,footer:formFooter('应用','save-customer-columns')});
}

function saveCustomerColumns() {
  const selected=[...document.querySelectorAll('[data-customer-column]:checked')].map(input=>input.dataset.customerColumn);
  if(!selected.includes('customer'))selected.unshift('customer');
  state.customerVisibleColumns=new Set(selected);closeModal();renderPage();
}

function applyCustomerColumnVisibility() {
  const table=document.getElementById('customerTable');if(!table)return;
  const indexes={customer:2,type:3,country:4,city:5,contact:6,phone:7,email:8,website:9,owner:10,source:11,orders:12,total:13,rating:14,updated:15};
  Object.entries(indexes).forEach(([key,index])=>table.querySelectorAll(`tr > *:nth-child(${index})`).forEach(cell=>{cell.hidden=!state.customerVisibleColumns.has(key);}));
}

function filterCards(selector, dataKey, query) {
  document.querySelectorAll(selector).forEach(card => card.hidden = !card.dataset[dataKey].toLowerCase().includes(query.toLowerCase()));
}

function openModal({ title, eyebrow='AI Assistant', body, footer='', wide=false, context=null, dismissOnBackdrop=true }) {
  if (!document.getElementById('drawerBackdrop').hidden) closeDrawer();
  state.modalContext = context;
  state.modalDismissOnBackdrop = dismissOnBackdrop;
  document.getElementById('modalTitle').textContent = title;
  document.getElementById('modalEyebrow').textContent = eyebrow;
  document.getElementById('modalBody').innerHTML = body;
  document.getElementById('modalFooter').innerHTML = footer;
  document.getElementById('modal').classList.toggle('wide', wide);
  document.getElementById('modalBackdrop').hidden = false;
  syncOverlayScroll();
  applyIcons();
  applyEnglishUI(document.getElementById('modal'));
}

function syncOverlayScroll() {
  const modalOpen = !document.getElementById('modalBackdrop').hidden;
  const drawerOpen = !document.getElementById('drawerBackdrop').hidden;
  const commandOpen = !document.getElementById('commandBackdrop').hidden;
  document.body.style.overflow = modalOpen || drawerOpen || commandOpen ? 'hidden' : '';
}

// confirmChoice 弹出"是/否"选择对话框，返回 Promise<boolean>。
// 是 -> resolve(true)（保留原记录）；否 -> resolve(false)（删除原记录）。
// 取消（关闭弹窗）-> resolve(null)。
function confirmChoice({ title, question, yesLabel='是', noLabel='否', description='' }) {
  return new Promise(resolve => {
    let resolved = false;
    let cleanup = () => {};
    const finish = (value) => {
      if (resolved) return;
      resolved = true;
      cleanup();
      closeModal();
      resolve(value);
    };
    const body = `<div class="confirm-dialog"><p class="confirm-question">${escapeHTML(question)}</p>${description ? `<p class="secondary-text" style="margin-top:8px">${escapeHTML(description)}</p>` : ''}</div>`;
    const footer = `<button class="button" data-action="confirm-choice-cancel">取消</button><button class="button danger" data-action="confirm-choice-no">${escapeHTML(noLabel)}</button><button class="button primary" data-action="confirm-choice-yes">${escapeHTML(yesLabel)}</button>`;
    if (!document.getElementById('drawerBackdrop').hidden) closeDrawer();
    state.modalContext = null;
    document.getElementById('modalTitle').textContent = title;
    document.getElementById('modalEyebrow').textContent = '确认操作';
    document.getElementById('modalBody').innerHTML = body;
    document.getElementById('modalFooter').innerHTML = footer;
    document.getElementById('modal').classList.remove('wide');
    document.getElementById('modalBackdrop').hidden = false;
    syncOverlayScroll();
    applyEnglishUI(document.getElementById('modal'));
    applyIcons();
    const onChoice = (event) => {
      const target = event.target.closest('[data-action]');
      if (!target) return;
      const action = target.dataset.action;
      if (action === 'confirm-choice-yes') finish(true);
      else if (action === 'confirm-choice-no') finish(false);
      else if (action === 'confirm-choice-cancel' || action === 'close-modal') finish(null);
    };
    const footerEl = document.getElementById('modalFooter');
    footerEl.addEventListener('click', onChoice);
    // 同步拦截 backdrop 上的取消
    const backdrop = document.getElementById('modalBackdrop');
    const backdropHandler = (event) => {
      if (event.target === backdrop) finish(null);
    };
    backdrop.addEventListener('click', backdropHandler);
    cleanup = () => {
      footerEl.removeEventListener('click', onChoice);
      backdrop.removeEventListener('click', backdropHandler);
    };
  });
}
function channelQRCloseWarning() {
  if (state.modalContext?.kind !== 'channel-qr') return '';
  if (!state.channelQR?.sessionId) return '';
  const status = String(state.channelQR?.status || '').toLowerCase();
  if (status === 'success' || status === 'error' || status === 'expired') return '';
  if (status === 'connecting' || status === 'finalizing' || Boolean(state.channelQR?.finalizing)) {
    if (state.modalContext.channel === 'openclaw-weixin') {
      return text(
        '微信扫码授权已确认，OpenClaw 正在完成配置和账号连接。现在关闭会取消本次后台收尾，确定关闭吗？',
        'WeChat authorization is confirmed and OpenClaw is completing configuration and account connection. Closing now cancels this background finalization. Close anyway?',
      );
    }
    return text(
      '扫码授权已确认，OpenClaw 正在完成配置和账号连接。建议等待绑定成功后再关闭；现在关闭将无法看到最终结果，但不会中断后台处理。确定关闭吗？',
      'The QR authorization is confirmed and OpenClaw is completing configuration and account connection. We recommend waiting for binding to succeed. Closing now hides the final result but does not interrupt background processing. Close anyway?',
    );
  }
  return text(
    '当前通道尚未绑定成功。现在关闭可能导致本次二维码失效，之后可能需要重新生成并扫码。确定关闭吗？',
    'This channel has not been bound successfully. Closing now may invalidate this QR code, and you may need to generate and scan a new one. Close anyway?',
  );
}

function requestCloseModal() {
  if (state.upgradeImportPending) return false;
  if(state.upgradeInstallPending)return false;
  if (state.modalContext?.kind === 'channel-account' && state.modalContext.channel === 'wecom' && isChannelActionLoading('wecom', 'save')) {
    toast(
      text('企业微信验证进行中', 'WeCom validation in progress'),
      text('正在保存配置并验证企业微信连接，请等待完成后再关闭窗口。', 'The WeCom configuration is being saved and validated. Wait for it to finish before closing this window.'),
      'warning',
    );
    return false;
  }
  const warning = channelQRCloseWarning();
  if (warning && !window.confirm(warning)) return false;
  closeModal();
  return true;
}

function cancelPendingWhatsAppQR(session) {
  if (!session?.sessionId || session.status !== 'pending' || session.finalizing) return Promise.resolve();
  const request = apiFetch(`/api/v1/openclaw/channels/whatsapp/login/${encodeURIComponent(session.sessionId)}/cancel`, {
    method: 'POST', body: '{}',
  }).catch(() => null);
  const tracked = request.finally(() => {
    if (state.whatsappQRCancelPromise === tracked) state.whatsappQRCancelPromise = null;
  });
  state.whatsappQRCancelPromise = tracked;
  return tracked;
}

function cancelPendingChannelQR(channel, session) {
  const status = String(session?.status || '').toLowerCase();
  if (channel !== 'openclaw-weixin' || !session?.sessionId || !['pending', 'connecting', 'finalizing'].includes(status)) return Promise.resolve();
  const request = apiFetch(`/api/v1/openclaw/channels/${encodeURIComponent(channel)}/login/${encodeURIComponent(session.sessionId)}/cancel`, {
    method: 'POST', body: '{}',
  }).catch(() => null);
  const tracked = request.finally(() => {
    if (state.weixinQRCancelPromise === tracked) state.weixinQRCancelPromise = null;
  });
  state.weixinQRCancelPromise = tracked;
  return tracked;
}

function closeModal() {
  const closedQRChannel = state.modalContext?.kind === 'channel-qr' ? state.modalContext.channel : '';
  const closedTelegramAccount = state.modalContext?.kind === 'channel-account' && state.modalContext.channel === 'telegram';
  const pendingWeixinQR = closedQRChannel === 'openclaw-weixin' ? { ...(state.channelQR || {}) } : null;
  const pendingWhatsAppQR = closedQRChannel === 'whatsapp' ? { ...(state.channelQR || {}) } : null;
  stopChannelQRPoll();
  if (closedTelegramAccount) stopTelegramPairingPoll();
  state.modalContext = null;
  state.modalDismissOnBackdrop = true;
  state.channelQR = null;
  state.channelQRStartedAt = 0;
  state.activeAgentChatID='';
  state.mailAgentSetupDraft=null;
  clearModelDraftAPIKey();
  document.getElementById('modalBackdrop').hidden = true;
  syncOverlayScroll();
  cancelPendingChannelQR('openclaw-weixin', pendingWeixinQR);
  cancelPendingWhatsAppQR(pendingWhatsAppQR);
  if (closedQRChannel) void loadOpenClawChannels(true).catch(()=>null);
}
function openDrawer({ title, eyebrow='记录详情', body }) {
  document.getElementById('drawerTitle').textContent = title;
  document.getElementById('drawerEyebrow').textContent = eyebrow;
  document.getElementById('drawerBody').innerHTML = body;
  document.getElementById('drawerBackdrop').hidden = false;
  syncOverlayScroll();
  applyIcons();
  applyEnglishUI(document.getElementById('drawer'));
}
function closeDrawer() { document.getElementById('drawerBackdrop').hidden = true; syncOverlayScroll(); }

function formFooter(primary='保存', action='save-form') { return `<button class="button ghost" data-action="close-modal">取消</button><button class="button primary" data-action="${action}">${icon('check')}${primary}</button>`; }
function inputField(label, value='', required=false, full=false, type='text', id='') { return `<div class="form-field ${full?'full':''}"><label>${label}${required?' <span class="required">*</span>':''}</label><input class="input" ${id?`id="${id}"`:''} type="${type}" value="${escapeAttr(value)}"></div>`; }
function emailInputField(label, value='', required=false, id='') { return `<div class="form-field"><label for="${escapeAttr(id)}">${label}${required?' <span class="required">*</span>':''}</label><input class="input" id="${escapeAttr(id)}" type="text" inputmode="email" autocomplete="email" spellcheck="false" value="${escapeAttr(value)}"></div>`; }
function portInputField(label, value='', required=false, id='') { return `<div class="form-field"><label for="${escapeAttr(id)}">${label}${required?' <span class="required">*</span>':''}</label><input class="input" id="${escapeAttr(id)}" type="text" inputmode="numeric" pattern="[0-9]{1,5}" maxlength="5" autocomplete="off" spellcheck="false" value="${escapeAttr(value)}"></div>`; }
function bindPortInput(id) {
  const input=document.getElementById(id);
  if (!input) return;
  input.addEventListener('beforeinput', event => {
    if (event.inputType?.startsWith('delete') || event.inputType?.startsWith('history')) return;
    if (event.data && !/^[0-9]+$/.test(event.data)) event.preventDefault();
  });
  input.addEventListener('keydown', event => {
    if (event.ctrlKey || event.metaKey || event.altKey) return;
    if (event.key.length === 1 && !/[0-9]/.test(event.key)) event.preventDefault();
  });
  input.addEventListener('paste', event => {
    const value=event.clipboardData?.getData('text') || '';
    if (!/^[0-9]+$/.test(value)) event.preventDefault();
  });
  input.addEventListener('input', () => {
    const normalized=input.value.replace(/[^0-9]/g,'').slice(0,5);
    if (input.value !== normalized) input.value=normalized;
  });
}
function secretInputField(label, id, value='') { return `<div class="form-field"><label>${label}</label><div class="mailbox-password-input"><input class="input" id="${escapeAttr(id)}" type="password" autocomplete="new-password" value="${escapeAttr(value)}"><button type="button" class="mailbox-password-toggle" data-action="toggle-mail-secret" data-target="${escapeAttr(id)}" title="${text('当前已隐藏，点击显示原文','Hidden. Show plaintext')}" aria-label="${text('当前已隐藏，点击显示原文','Hidden. Show plaintext')}">${icon('eye-off')}</button></div></div>`; }
function toggleSecretVisibility(button, target) {
  const input=document.getElementById(target);
  if (!input) return;
  input.type=input.type==='password'?'text':'password';
  const hidden=input.type==='password';
  button.innerHTML=icon(hidden?'eye-off':'eye');
  button.title=hidden?text('当前已隐藏，点击显示原文','Hidden. Show plaintext'):text('当前已显示，点击隐藏原文','Visible. Hide plaintext');
  button.setAttribute('aria-label',button.title);
  applyIcons();
}
function selectField(label, options, full=false, id='', selected='') {
  return `<div class="form-field ${full?'full':''}"><label>${label}</label><select class="select" ${id?`id="${id}"`:''}>${options.map(option => {
    const value = typeof option === 'object' ? option.value : option;
    const text = typeof option === 'object' ? option.label : option;
    return `<option value="${escapeAttr(value)}" ${String(value)===String(selected)?'selected':''}>${escapeHTML(text)}</option>`;
  }).join('')}</select></div>`;
}
function relationField(label, target, items, selected='') {
  const values = items.map(item => typeof item === 'string' ? item : item.label);
  return `<div class="form-field relation-field"><label>${label}</label><div class="relation-picker"><input class="input relation-input" id="${target}" data-relation-input="${target}" value="${escapeAttr(selected)}" autocomplete="off" placeholder="输入名称进行模糊匹配"><div class="relation-options" id="${target}Options" hidden></div></div></div>`;
}
function relationOptions(target, values, query='') {
  const needle = String(query || '').trim().toLowerCase();
  if (!needle || needle === '__all__') return values.slice(0, 20).map(value => `<button type="button" class="relation-option" data-action="relation-select" data-target="${target}" data-value="${escapeAttr(value)}">${escapeHTML(value)}</button>`).join('') || `<span class="relation-empty">未找到匹配项</span>`;
  const matches = values.filter(value => value.toLowerCase().includes(needle)).slice(0, 8);
  return matches.map(value => `<button type="button" class="relation-option" data-action="relation-select" data-target="${target}" data-value="${escapeAttr(value)}">${escapeHTML(value)}</button>`).join('') || `<span class="relation-empty">未找到匹配项</span>`;
}
function formText(id) { return document.getElementById(id)?.value.trim() || ''; }
function formNumber(id) { return Number(document.getElementById(id)?.value || 0); }
function nowText() { return new Date().toISOString().slice(0, 16).replace('T', ' '); }
function nextRecordId(prefix, list) { return `${prefix}-${String(list.length + 1).padStart(4, '0')}`; }
function moneyNumber(value) { const number = Number(String(value || '').replace(/[^0-9.-]/g, '')); return Number.isFinite(number) ? number : 0; }
function formatMoney(value, currency='EUR') { return `${currency} ${Number(value || 0).toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`; }
function formatBytes(value) {
  const bytes=Number(value||0);
  if(bytes<1024)return `${bytes} B`;
  if(bytes<1024*1024)return `${(bytes/1024).toFixed(1)} KB`;
  if(bytes<1024*1024*1024)return `${(bytes/1024/1024).toFixed(1)} MB`;
  return `${(bytes/1024/1024/1024).toFixed(1)} GB`;
}
function sortHeader(label, module, field, sort) {
  const active = sort.field === field;
  const direction = active ? sort.direction : '';
  const iconName = direction === 'asc' ? 'arrow-up' : direction === 'desc' ? 'arrow-down' : 'arrow-up-down';
  const directionText = direction === 'asc' ? '升序' : direction === 'desc' ? '降序' : '未排序';
  return `<button type="button" class="sort-button ${active?'active':''}" data-action="sort-table" data-module="${module}" data-field="${field}" title="${escapeAttr(label)}：${directionText}" aria-label="${escapeAttr(label)}，当前${directionText}"><span>${escapeHTML(label)}</span>${icon(iconName)}</button>`;
}
function sortRows(rows, sort, fields) {
  const getter = fields[sort.field];
  if (!getter) return rows;
  const direction = sort.direction === 'asc' ? 1 : -1;
  return rows.sort((a, b) => {
    const left = getter(a); const right = getter(b);
    if (typeof left === 'number' && typeof right === 'number') return (left - right) * direction;
    return String(left ?? '').localeCompare(String(right ?? ''), 'zh-CN', { numeric: true }) * direction;
  });
}
function timestampValue(value) {
  if (!value) return 0;
  const text = String(value).trim();
  const parsed = new Date(text).getTime();
  if (Number.isFinite(parsed)) return parsed;
  const normalized = new Date(text.replace(' ', 'T')).getTime();
  return Number.isFinite(normalized) ? normalized : 0;
}
function rowCheckbox(module, id, label) {
  const checked = state.selectedRows[module]?.has(id) ? 'checked' : '';
  return `<input class="checkbox" type="checkbox" data-row-select data-module="${module}" data-id="${escapeAttr(id)}" aria-label="选择 ${escapeAttr(label)}" ${checked}>`;
}
function selectAllCheckbox(module, label) {
  return `<input class="checkbox" type="checkbox" data-select-all data-module="${module}" aria-label="全选当前${escapeAttr(label)}">`;
}
function toggleTableSort(module, field) {
  const key = `${module}Sort`;
  const current = state[key];
  state[key] = { field, direction: current.field === field && current.direction === 'desc' ? 'asc' : 'desc' };
  renderPage();
}
function productByID(id) { return products.find(product => product.id === id); }
function businessLines(record) {
  if (record?.lines?.length) return record.lines.map(line => ({ ...line }));
  const summary = String(record?.products || '');
  const product = products.find(item => summary.includes(item.id) || summary.includes(item.name) || (summary.includes('STA-100') && item.id === 'STA-100-EU')) || products.find(item => item.status === 'Active') || products[0];
  const quantity = Math.max(1, Number(summary.match(/[x×]\s*(\d+)/i)?.[1] || 1));
  const total = moneyNumber(record?.value);
  return product ? [{ productId: product.id, quantity, unitPrice: total > 0 ? total / quantity : moneyNumber(product.price), discount: 0 }] : [];
}
function lineProduct(line) { return productByID(line.productId) || products[0]; }
function lineSubtotal(line, withDiscount=false) {
  const discount = withDiscount ? Math.min(100, Math.max(0, Number(line.discount || 0))) : 0;
  return Math.max(0, Number(line.quantity || 0)) * Math.max(0, Number(line.unitPrice || 0)) * (1 - discount / 100);
}
function lineSummary(lines) {
  return lines.map(line => `${lineProduct(line)?.name || line.productId} x ${Number(line.quantity || 0)}`).join('；');
}
function detailLinesTable(lines, compact=false) {
  const rows = lines.map(line => `<tr><td>${escapeHTML(line.productName || lineProduct(line)?.name || line.productId)}</td><td>${Number(line.quantity)}</td><td>${formatMoney(line.unitPrice)}</td><td><strong>${formatMoney(line.amount ?? lineSubtotal(line))}</strong></td></tr>`).join('');
  return `<div class="data-wrap"><table class="data-table business-lines ${compact?'compact-lines':''}"><thead><tr><th>产品</th><th>数量</th><th>单价</th><th>小计</th></tr></thead><tbody>${rows}</tbody></table></div>`;
}
function productOptions(selected) {
  return products.filter(product => product.status === 'Active' || product.id === selected).map(product => `<option value="${escapeAttr(product.id)}" ${product.id===selected?'selected':''}>${escapeHTML(product.name)} (${escapeHTML(product.id)}) · 库存 ${product.stock}</option>`).join('');
}
function quoteDraftSubtotal() { return state.quoteDraftLines.reduce((total, line) => total + lineSubtotal(line, true), 0); }
function quoteDraftTotal() { return quoteDraftSubtotal() + formNumber('quoteFreight'); }
function refreshQuoteDraftTotals(currency=formText('quoteCurrency')||'EUR') {
  const subtotal = document.getElementById('quoteDraftSubtotal'); if (subtotal) subtotal.textContent = formatMoney(quoteDraftSubtotal(), currency);
  const freight = document.getElementById('quoteDraftFreight'); if (freight) freight.textContent = formatMoney(formNumber('quoteFreight'), currency);
  const tax = document.getElementById('quoteDraftTax'); if (tax) tax.textContent = formatMoney(formNumber('quoteTax'), currency);
  const total = document.getElementById('quoteDraftTotal'); if (total) total.textContent = formatMoney(quoteDraftTotal(), currency);
}
function renderQuoteDraftLines() {
  const body = document.getElementById('quoteLinesBody');
  if (!body) return;
  body.innerHTML = state.quoteDraftLines.map((line, index) => {
    const product = lineProduct(line);
    return `<tr><td><select class="select line-product" data-quote-line-field="productId" data-index="${index}">${productOptions(line.productId)}</select><small class="line-stock">可用库存 ${product?.stock ?? 0}</small></td><td><input class="input line-number" type="number" min="1" max="${product?.stock ?? 1}" value="${line.quantity}" data-quote-line-field="quantity" data-index="${index}"></td><td><input class="input line-price" type="number" min="0" step="0.01" value="${Number(line.unitPrice).toFixed(2)}" data-quote-line-field="unitPrice" data-index="${index}"></td><td><input class="input line-number" type="number" min="0" max="100" step="0.1" value="${Number(line.discount||0)}" data-quote-line-field="discount" data-index="${index}"></td><td><strong data-quote-line-subtotal="${index}">${formatMoney(lineSubtotal(line,true))}</strong></td><td><button type="button" class="table-icon" data-action="remove-quote-line" data-index="${index}" title="删除明细">${icon('trash-2')}</button></td></tr>`;
  }).join('');
  refreshQuoteDraftTotals();
  applyIcons();
}
function orderDraftTotal() { return state.orderDraftLines.reduce((total, line) => total + lineSubtotal(line), 0); }
function renderOrderDraftLines() {
  const body = document.getElementById('orderLinesBody');
  if (!body) return;
  body.innerHTML = state.orderDraftLines.map((line, index) => {
    const product = lineProduct(line);
    return `<tr><td><select class="select line-product" data-order-line-field="productId" data-index="${index}">${productOptions(line.productId)}</select><small class="line-stock">可用库存 ${product?.stock ?? 0}</small></td><td><input class="input line-number" type="number" min="1" max="${product?.stock ?? 1}" value="${line.quantity}" data-order-line-field="quantity" data-index="${index}"></td><td><input class="input line-price" type="number" min="0" step="0.01" value="${Number(line.unitPrice).toFixed(2)}" data-order-line-field="unitPrice" data-index="${index}"></td><td><strong data-order-line-subtotal="${index}">${formatMoney(lineSubtotal(line))}</strong></td><td><button type="button" class="table-icon" data-action="remove-order-line" data-index="${index}" title="删除明细">${icon('trash-2')}</button></td></tr>`;
  }).join('');
  const total = document.getElementById('orderDraftTotal'); if (total) total.textContent = formatMoney(orderDraftTotal());
  applyIcons();
}
function quoteLinesToOrder(lines) {
  return lines.map(line => ({ productId: line.productId, quantity: Number(line.quantity), unitPrice: Number(line.unitPrice) * (1 - Number(line.discount || 0) / 100) }));
}
function syncOrderFromQuote(value) {
  const quote = quotes.find(item => item.id === String(value || '').split(' · ')[0]);
  if (!quote) return;
  state.orderDraftLines = quoteLinesToOrder(businessLines(quote));
  const customerInput = document.getElementById('orderCustomer'); if (customerInput) customerInput.value = quote.customer;
  const source = document.getElementById('orderSource'); if (source) source.value = '从已接受报价创建';
  renderOrderDraftLines();
}
function downloadText(filename, content) {
  const blob = new Blob([content], { type: 'text/plain;charset=utf-8' });
  const link = document.createElement('a'); link.href = URL.createObjectURL(blob); link.download = filename; link.click();
  setTimeout(() => URL.revokeObjectURL(link.href), 1000);
}

function showMetric(key) {
  const m=metrics.find(x=>x.key===key);
  const items={tasks:tasks.slice(0,8).map(item=>`${item.title} · ${item.status || 'open'} · ${formatLocalizedDateTime(item.updatedAt || item.createdAt) || '未记录'}`),meetings:['暂无会议明细'],documents:['暂无文档处理明细'],orders:['暂无订单明细'],chats:['暂无智能体会话明细'],news:['暂无行业资讯明细']}[key] || ['暂无明细'];
  openModal({title:m.label,eyebrow:'今日业务摘要',body:`<div class="panel" style="margin-bottom:14px"><div class="panel-body"><span class="metric-label">当前数量</span><strong class="metric-number" style="display:block;margin-top:6px">${m.value}</strong><p class="secondary-text">${m.detail}</p></div></div><div class="timeline">${items.map(v=>`<div class="timeline-item"><h4>${escapeHTML(v)}</h4><p>来自 /api/v1/tasks 的实时待办列表</p></div>`).join('')}</div>`,footer:`<button class="button" data-action="close-modal">关闭</button>`});
}

function getAgentAllowlist(agentID) {
  return state.agentInternetAllowlists[agentID] || defaultInternetAllowlist;
}

function formatAttachmentSize(size=0) {
  const value = Number(size || 0);
  if (!value) return '';
  if (value < 1024) return `${value} B`;
  if (value < 1024 * 1024) return `${(value/1024).toFixed(1)} KB`;
  return `${(value/1024/1024).toFixed(1)} MB`;
}

function isImageAttachment(attachment={}) {
  return String(attachment.mime || '').startsWith('image/') || /\.(png|jpe?g|webp|gif|bmp)$/i.test(String(attachment.name || ''));
}

function renderMessageAttachments(message={}) {
  const attachments = Array.isArray(message.attachments) ? message.attachments : [];
  if (!attachments.length) return '';
  const status = message.attachmentStatus || '已随消息提交';
  return `<div class="message-attachments">${attachments.map(attachment=>{
    const meta = [attachment.mime, formatAttachmentSize(attachment.size)].filter(Boolean).join(' · ');
    if (isImageAttachment(attachment) && attachment.previewUrl) {
      return `<figure class="message-attachment image-attachment"><img src="${escapeAttr(attachment.previewUrl)}" alt="${escapeAttr(attachment.name || '图片附件')}"><figcaption><strong>${escapeHTML(attachment.name || '图片附件')}</strong>${meta?`<small>${escapeHTML(meta)}</small>`:''}</figcaption></figure>`;
    }
    return `<div class="message-attachment file-attachment">${icon('paperclip')}<span><strong>${escapeHTML(attachment.name || '附件')}</strong>${meta?`<small>${escapeHTML(meta)}</small>`:''}</span></div>`;
  }).join('')}<div class="attachment-status">${icon(message.attachmentStatus==='发送失败'?'triangle-alert':'check-circle-2')}${escapeHTML(status)}</div></div>`;
}

function renderComposerAttachment(attachment, index, attachmentIndex) {
  const thumb = isImageAttachment(attachment) && attachment.previewUrl ? `<img src="${escapeAttr(attachment.previewUrl)}" alt="${escapeAttr(attachment.name || '图片附件')}">` : icon('paperclip');
  return `<span class="composer-attachment-item">${thumb}<strong>${escapeHTML(attachment.name)}</strong><small>${escapeHTML(attachment.status || '待发送')}</small><button class="table-icon" data-action="remove-chat-attachment" data-agent="${index}" data-index="${attachmentIndex}" title="移除附件">${icon('x')}</button></span>`;
}

function normalizePipelineStage(stage={}) {
  const key = String(stage.stage || '').trim();
  const label = {
    received: '接收消息',
    'local-retrieval': 'Agent 知识库',
    'agent-knowledge-context': 'Agent 知识库',
    'query-fields': '查询条件',
    attachments: '附件处理',
    queue: '排队等待',
    'target-agent': '当前智能体',
    'openclaw-agent': 'OpenClaw 调用',
    'knowledge-agent': 'Agent 知识库',
    'domain-agents': '业务 Agent',
    'coordinator-agent': '统一汇总',
  }[key] || key || '处理阶段';
  const status = String(stage.status || '').toLowerCase();
  return { key, label, status, detail: stage.detail || '', durationMs: Number(stage.durationMs || 0), reason: stage.reason || '', data: stage.data || '' };
}

function renderMessagePipeline(message={}) {
  const pipeline = Array.isArray(message.pipeline) ? message.pipeline.map(normalizePipelineStage) : [];
  if (!pipeline.length) return '';
  return `<div class="message-pipeline">${pipeline.map(stage=>{
    const tip = pipelineStageTooltip(stage);
    const stageIcon = stage.status === 'failed' ? 'circle-x' : stage.status === 'cancelled' ? 'square' : stage.status === 'partial' ? 'triangle-alert' : 'check-circle-2';
    return `<span class="pipeline-chip ${escapeAttr(stage.status || 'pending')}" title="${escapeAttr(tip)}">${icon(stageIcon)}${escapeHTML(stage.label)}${stage.durationMs?`<small>${escapeHTML(formatDurationMs(stage.durationMs))}</small>`:''}</span>`;
  }).join('')}</div>`;
}

function renderMessageTiming(message={}) {
  const total = Number(message.totalDurationMs || 0);
  if (!total) return '';
  return `<div class="message-timing">${icon('clock-3')}<span>总耗时 ${escapeHTML(formatDurationMs(total))}</span></div>`;
}

function pipelineStageTooltip(stage={}) {
  return stage.data || stage.detail || '该阶段未返回可展示的数据。';
}

function renderAgentChatProgress(agentID) {
  const progress = state.agentChatProgress[agentID];
  if (!progress) return '';
  const activeIndex = Math.max(0, Number(progress.index || 0));
  const failed = progress.status === 'failed';
  const done = progress.status === 'done';
  const steps = progress.steps || chatProgressSteps.map(([key,label])=>({key,label}));
  const elapsedSeconds = Number.isFinite(Number(progress.elapsedSeconds))
    ? Number(progress.elapsedSeconds)
    : progress.startedAt
      ? Math.max(0, Math.floor((Date.now() - progress.startedAt) / 1000))
      : 0;
  const elapsedLabel = elapsedSeconds < 60
    ? `${elapsedSeconds} 秒`
    : `${Math.floor(elapsedSeconds / 60)} 分 ${elapsedSeconds % 60} 秒`;
  const timeState = failed ? 'failed' : done ? 'done' : 'running';
  const activeStep = steps[Math.min(activeIndex, Math.max(0, steps.length - 1))] || {};
  const progressDetail = progress.detail || (done ? 'OpenClaw 已返回结果' : `${activeStep.label || 'OpenClaw'}处理中...`);
  return `<div class="chat-progress ${failed?'failed':done?'done':''}" title="${escapeAttr(progressDetail)}"><div class="progress-line">${steps.map((step,index)=>{
    const stepStatus = String(step.status || '').toLowerCase();
    const stateClass = stepStatus === 'failed' || stepStatus === 'error'
      ? 'failed'
      : stepStatus === 'partial'
        ? 'partial'
        : failed && index===activeIndex ? 'failed' : index < activeIndex || done ? 'done' : index === activeIndex ? 'active' : 'pending';
    const tip = progressStepTooltip(step, stateClass, progress);
    return `<span class="${stateClass}" title="${escapeAttr(tip)}"><i></i>${escapeHTML(step.label)}${step.durationMs?`<small>${escapeHTML(formatDurationMs(step.durationMs))}</small>`:''}</span>`;
  }).join('')}</div><div class="progress-time"><span>${escapeHTML(done?'已完成':failed?'生成失败':'生成中')}</span><div class="progress-time-track"><i class="${timeState}"></i></div><strong>${elapsedLabel}</strong></div></div>`;
}

function progressStepTooltip(step={}, stateClass='', progress={}) {
  return step.data || step.detail || (stateClass === 'active' ? progress.detail : '') || '该阶段暂未返回可展示的数据。';
}

function renderAgentMessage(message, index, messageIndex) {
  const modelMeta = message.model ? ` · ${message.provider ? `${escapeHTML(message.provider)}/` : ''}${escapeHTML(message.model)}` : '';
  const caseAction = message.role !== 'user' && !message.error && !message.caseConfirmed ? `<button class="link-button" data-action="confirm-agent-answer" data-agent="${index}" data-message-index="${messageIndex}">确认并存入案例</button>` : '';
  return `<div class="message-row ${message.role === 'user' ? 'user' : ''}"><div class="message ${message.role === 'user' ? 'user' : message.error ? 'error' : ''}">${escapeHTML(message.text).replace(/\n/g,'<br>')}${renderMessageAttachments(message)}${renderMessagePipeline(message)}${renderMessageTiming(message)}${message.error && message.retry ? `<button class="link-button message-retry" data-action="retry-chat" data-agent="${index}" data-message="${escapeAttr(message.retry || '')}">重新发送</button>` : ''}${caseAction}<time>${escapeHTML(message.time || '')}${modelMeta}</time></div></div>`;
}

function renderAgentChatBody(index) {
  const a = agents[index];
  const agentID = agentIDs[index];
  const messages = state.agentChats[agentID] || [];
  const historyLoading = Boolean(state.agentChatHistoryLoading[agentID]);
  const selectedModel = agentSelectedModel(agentID);
  const defaultModel = currentDefaultModelKey();
  const defaultUsable = isCurrentDefaultModelUsable();
  const testedModels = chatModelOptions(defaultModel);
  const modelOptions = testedModels.map(model=>`<option value="${escapeAttr(model.key)}" ${selectedModel===model.key?'selected':''}>${escapeHTML(model.name)} · ${escapeHTML(model.key)}</option>`).join('');
  const agentAttachments = state.chatAttachmentsByAgent?.[agentID] || [];
  const attachments = agentAttachments.map((attachment,attachmentIndex)=>renderComposerAttachment(attachment,index,attachmentIndex)).join('');
  const modelHint = state.openClawModelsLoading
    ? '<div class="chat-model-loading"><span class="secondary-text">正在读取 OpenClaw 已配置模型...</span></div>'
    : !defaultUsable && !testedModels.length
      ? '<div class="chat-model-loading"><span class="secondary-text">暂无可用默认模型，请先到设置中配置并测试模型。</span></div>'
      : defaultModel && !defaultUsable
        ? '<div class="chat-model-loading"><span class="secondary-text">当前默认模型尚未测试通过，请选择已测试模型或到设置中重新测试。</span></div>'
        : '';
  const busy = Boolean(state.agentChatPending[agentID]);
  const quickPrompts = (agentID === 'mail_reader' ? ['查看未读邮件','搜索并总结邮件','写邮件并发送'] : a[5].slice(0,3)).map(v=>`<button ${busy?'disabled':''} data-action="chat-quick-prompt" data-agent="${index}" data-prompt="${escapeAttr(v)}">${escapeHTML(v)}</button>`).join('');
  return `<div class="chat-layout"><aside class="chat-side"><div class="chat-side-head"><h3>统一智能处理</h3><span>系统编排</span></div><div class="chat-source policy-fixed"><span class="agent-icon">${icon('workflow')}</span><span><strong>本地证据 → 协调器 → 领域 Agent</strong><small>页面不区分本地或联网结果，系统按规则自动整合。</small></span></div><button class="button ghost small source-settings-button" data-action="agent-allowlist" data-agent="${index}">${icon('shield-check')}联网白名单</button><p class="chat-source-note">白名单属于后台安全配置，不是本次聊天的来源选择。冲突数据会全部保留并标记。</p></aside><section class="chat-main"><header class="chat-head"><div><strong>${agentEmojis[index]} ${escapeHTML(a[0])}</strong><span>${escapeHTML(agentID)}</span></div><span>${badge(state.modelConfigured?'Active':'Review')}</span></header><div class="chat-messages" id="chatMessages"><div class="message-row"><div class="message"><strong>${escapeHTML(a[0])}</strong><br>已连接 A100 Private AI Assistant 统一任务协调器，消息将按页面规则分发给专业智能体。<time>当前会话</time></div></div>${historyLoading ? `<div class="chat-history-loading">${icon('loader-circle')}正在从 OpenClaw 读取历史消息...</div>` : ''}${messages.map((m,messageIndex)=>renderAgentMessage(m,index,messageIndex)).join('')}</div><div class="chat-status" id="chatStatus" data-agent="${escapeAttr(agentID)}" aria-live="polite">${renderAgentChatProgress(agentID)}</div><div class="chat-composer"><div id="chatAttachmentList" class="chat-attachments composer-attachments">${attachments}</div><div class="chat-compose-tools"><div class="chat-attachment-tools"><button class="icon-button" data-action="choose-chat-image" title="上传图片" aria-label="上传图片">${icon('image-up')}</button><button class="icon-button" data-action="choose-chat-file" title="上传文件" aria-label="上传文件">${icon('file-up')}</button></div><span class="chat-compose-spacer"></span><label class="chat-model-picker"><span>模型</span><select class="select" id="chatModelSelect"><option value="">使用默认模型${defaultModel?`（${escapeHTML(defaultModel)}）`:''}</option>${modelOptions}</select></label><input id="chatImageInput" type="file" accept="image/*" hidden><input id="chatFileInput" type="file" hidden></div>${modelHint}<div class="chat-input-row"><textarea class="textarea" id="chatInput" maxlength="32768" rows="2" placeholder="${busy?'当前消息处理中，可点击右侧停止':'向 '+escapeAttr(a[0])+' 发送消息，Enter 发送，Shift+Enter 换行'}"></textarea><button class="icon-button chat-send ${busy?'chat-stop':''}" data-action="${busy?'stop-chat':'send-chat'}" data-agent="${index}" title="${busy?'停止当前 Agent 调用':'发送消息'}" aria-label="${busy?'停止当前 Agent 调用':'发送消息'}">${icon(busy?'square':'send')}</button></div><div class="chat-quick-prompts inline">${quickPrompts}</div></div></section></div>`;
}

function renderMailMessage(message) { const user=message.role==='user'; return `<div class="message-row ${user?'user':''}"><div class="message ${user?'user':message.error?'error':''}">${escapeHTML(message.text||'').replace(/\n/g,'<br>')}${renderMessageAttachments(message)}<time>${escapeHTML(message.time||'')}</time></div></div>`; }
function renderMailAgentChatBody() {
  const id='mail_reader', messages=state.agentChats[id]||[], busy=Boolean(state.agentChatPending[id]), historyLoading=Boolean(state.agentChatHistoryLoading[id]), selected=agentSelectedModel(id), defaultModel=currentDefaultModelKey();
  const interactionsDisabled=historyLoading ? ' disabled' : '';
  const attachments=(state.chatAttachmentsByAgent?.[id]||[]).map((attachment,index)=>`<span class="composer-attachment-item">${isImageAttachment(attachment)&&attachment.previewUrl?`<img src="${escapeAttr(attachment.previewUrl)}" alt="${escapeAttr(attachment.name||'image')}">`:icon('paperclip')}<strong>${escapeHTML(attachment.name||'attachment')}</strong><small>${escapeHTML(attachment.status||text('待发送','Ready to send'))}</small><button class="table-icon" data-action="remove-mail-chat-attachment" data-index="${index}" title="${text('移除附件','Remove attachment')}">${icon('x')}</button></span>`).join('');
  const options=chatModelOptions(defaultModel).map(m=>`<option value="${escapeAttr(m.key)}" ${selected===m.key?'selected':''}>${escapeHTML(m.name)} · ${escapeHTML(m.key)}</option>`).join('');
  const hint=state.openClawModelsLoading?`<div class="chat-model-loading"><span class="secondary-text">${text('正在读取 OpenClaw 已配置模型...','Loading configured OpenClaw models...')}</span></div>`:(!isCurrentDefaultModelUsable()&&!options?`<div class="chat-model-loading"><span class="secondary-text">${text('暂无可用模型，请先到模型设置配置并测试。','No model is available. Configure and test one in Model settings first.')}</span></div>`:'');
  const quick=[text('查看未读邮件','View unread mail'),text('搜索并总结邮件','Search and summarize mail'),text('写邮件并发送','Write and send email')].map(v=>`<button ${(busy||historyLoading)?'disabled':''} data-action="mail-chat-quick" data-prompt="${escapeAttr(v)}">${escapeHTML(v)}</button>`).join('');
  const status=historyLoading
    ? text('正在读取历史消息…','Loading message history…')
    : busy ? text('正在处理邮件请求…','Processing mail request…') : '';
  return `<section class="chat-main mail-agent-chat"><header class="chat-head"><span class="mail-agent-session-label">${text('当前会话','Current session')}</span></header><div class="chat-messages" id="mailChatMessages"><div class="message-row"><div class="message">${text('已连接邮箱智能体，可以开始处理邮件。','Email Agent is connected and ready to process mail.')}<time>${text('当前会话','Current session')}</time></div></div>${historyLoading?`<div class="chat-history-loading">${icon('loader-circle')}${text('正在读取历史消息…','Loading message history…')}</div>`:''}${messages.map(renderMailMessage).join('')}</div><div class="chat-status" aria-live="polite">${status}</div><div class="chat-composer"><div id="mailChatAttachmentList" class="chat-attachments composer-attachments">${attachments}</div><div class="chat-compose-tools"><div class="chat-attachment-tools"><button class="icon-button" data-action="choose-mail-chat-image" title="${text('上传图片','Upload image')}" aria-label="${text('上传图片','Upload image')}"${interactionsDisabled}>${icon('image-up')}</button><button class="icon-button" data-action="choose-mail-chat-file" title="${text('上传文件','Upload file')}" aria-label="${text('上传文件','Upload file')}"${interactionsDisabled}>${icon('file-up')}</button></div><span class="chat-compose-spacer"></span><label class="chat-model-picker"><span>${text('模型','Model')}</span><select class="select" id="mailChatModelSelect"${interactionsDisabled}><option value="">${text('使用默认模型','Use default model')}${defaultModel?`（${escapeHTML(defaultModel)}）`:''}</option>${options}</select></label><input id="mailChatImageInput" type="file" accept="image/*" hidden><input id="mailChatFileInput" type="file" hidden></div>${hint}<div class="chat-input-row"><textarea class="textarea" id="mailChatInput" maxlength="32768" rows="2"${interactionsDisabled} placeholder="${text('向邮箱智能体发送消息，开始使用相关功能','Message Email Agent to get started')}">${escapeHTML(state.mailAgentChatDraft||'')}</textarea><button class="icon-button chat-send ${busy?'chat-stop':''}" data-action="${busy?'stop-mail-chat':'send-mail-chat'}" title="${busy?text('停止当前请求','Stop request'):text('发送消息','Send message')}" aria-label="${busy?text('停止当前请求','Stop request'):text('发送消息','Send message')}"${historyLoading&&!busy?' disabled':''}>${icon(busy?'square':'send')}</button></div><div class="chat-quick-prompts inline">${quick}</div></div></section>`;
}
function latestMailAgentUserMessage(){const history=state.agentChats.mail_reader||[];for(let index=history.length-1;index>=0;index--){const message=history[index];if(message?.role==='user'&&String(message.text||'').trim())return message.text}return ''}
function wireMailAgentChat(){const input=document.getElementById('mailChatInput');input?.addEventListener('input',()=>{state.mailAgentChatDraft=input.value});input?.addEventListener('keydown',e=>{if(e.key==='ArrowUp'&&!e.shiftKey&&!e.altKey&&!e.ctrlKey&&!e.metaKey&&!input.value&&input.selectionStart===0&&input.selectionEnd===0){const previous=latestMailAgentUserMessage();if(previous){e.preventDefault();state.mailAgentChatDraft=previous;input.value=previous;input.setSelectionRange(previous.length,previous.length)}return}if(e.key==='Enter'&&!e.shiftKey&&!e.isComposing){e.preventDefault();void sendMailAgentMessage()}});input?.addEventListener('paste',e=>{const items=[...(e.clipboardData?.items||[])];const imageItem=items.find(item=>item.kind==='file'&&item.type.startsWith('image/'));const image=imageItem?.getAsFile()||[...(e.clipboardData?.files||[])].find(file=>file.type.startsWith('image/'));if(image){e.preventDefault();void uploadMailChatAttachment(image)}});document.getElementById('mailChatModelSelect')?.addEventListener('change',e=>{const v=normalizeAgentMessageModel(e.target.value);if(v)state.agentModelSelections.mail_reader=v;else delete state.agentModelSelections.mail_reader;void savePreferences()});document.getElementById('mailChatImageInput')?.addEventListener('change',e=>void uploadMailChatAttachment(e.target.files?.[0]));document.getElementById('mailChatFileInput')?.addEventListener('change',e=>void uploadMailChatAttachment(e.target.files?.[0]));input?.focus();const box=document.getElementById('mailChatMessages');if(box)box.scrollTop=box.scrollHeight}
async function uploadMailChatAttachment(file){if(!file)return;if(file.size>25*1024*1024){toast(text('附件过大','Attachment too large'),text('单个附件不能超过 25 MB。','Each attachment must be 25 MB or smaller.'),'warning');return}const form=new FormData();form.append('file',file);try{const data=await apiFetch('/api/v1/assistant/attachments',{method:'POST',body:form}),attachment=data.attachment||{};attachment.localId=`att-${Date.now()}-${Math.random().toString(16).slice(2)}`;attachment.previewUrl=file.type.startsWith('image/')?URL.createObjectURL(file):'';attachment.status=text('已上传到 A100，待随消息发送','Uploaded to A100, ready to send');if(!state.chatAttachmentsByAgent.mail_reader)state.chatAttachmentsByAgent.mail_reader=[];state.chatAttachmentsByAgent.mail_reader.push(attachment);refreshMailAgentChat()}catch(error){toast(text('附件上传失败','Attachment upload failed'),error.message,'warning')}}
function refreshMailAgentChat(){const modalContext=state.modalContext;if(document.getElementById('modalBackdrop')?.hidden||modalContext?.kind!=='mail-agent')return;const input=document.getElementById('mailChatInput');if(input)state.mailAgentChatDraft=input.value;const body=document.getElementById('modalBody');if(!body)return;body.innerHTML=renderMailAgentChatBody();applyIcons();wireMailAgentChat()}
async function loadMailAgentHistory(){
  const id='mail_reader';
  if(state.agentChatHistoryLoaded[id]||state.agentChatHistoryLoading[id])return;
  state.agentChatHistoryLoading[id]=true;
  refreshMailAgentChat();
  try{
    const d=await apiFetch('/api/v1/mail-agent/history');
    const persisted=(d.messages||[]).map(m=>({role:m.role==='user'?'user':'agent',text:m.text||'',time:formatLocalizedTime(m.createdAt||new Date().toISOString())}));
    // Sending is disabled while history is read. Retain any locally queued
    // message as a final safeguard if a request was already in flight.
    const current=state.agentChats[id]||[];
    const localPending=current.filter(message=>message?.mailRequestID);
    state.agentChats[id]=persisted.concat(localPending);
  }catch(error){
    toast(text('历史消息读取失败','Unable to load message history'),error.message,'warning');
  }finally{
    state.agentChatHistoryLoading[id]=false;
    state.agentChatHistoryLoaded[id]=true;
    refreshMailAgentChat();
  }
}
async function sendMailAgentMessage(provided=''){const input=document.getElementById('mailChatInput'),id='mail_reader';if(state.agentChatPending[id])return;const message=String(provided||input?.value||'').trim();if(!message){toast(text('请输入消息','Enter a message'),text('消息不能为空。','Message cannot be empty.'),'warning');return}if(!state.modelConfigured){toast(text('请先配置模型','Configure a model first'),text('邮箱智能体需要先在模型设置中配置并测试可用模型。','Configure and test an available model in Model settings first.'),'warning');return}const attachments=state.chatAttachmentsByAgent[id]||[],payloadAttachments=payloadChatAttachments(attachments),displayAttachments=cloneChatAttachments(attachments),h=state.agentChats[id]||(state.agentChats[id]=[]);state.chatAttachmentsByAgent[id]=[];h.push({role:'user',text:message,attachments:displayAttachments,attachmentStatus:displayAttachments.length?text('正在提交给 OpenClaw','Submitting to OpenClaw'):'',time:formatLocalizedTime(new Date().toISOString())});if(input&&!provided)input.value='';const c=new AbortController();state.agentChatControllers[id]=c;state.agentChatPending[id]=true;refreshMailAgentChat();try{const model=normalizeAgentMessageModel(agentSelectedModel(id)),body={message,attachments:payloadAttachments,sessionKey:'a100-mail-reader',lang:state.lang};if(model)body.model=model;const result=await apiFetch('/api/v1/mail-agent/chat',{method:'POST',signal:c.signal,body:JSON.stringify(body)});h[h.length-1].attachmentStatus=displayAttachments.length?text('已随消息提交给 OpenClaw','Attachments submitted to OpenClaw'):'';h.push({role:'agent',text:result.text||text('OpenClaw 未返回文本内容。','OpenClaw returned no text.'),time:formatLocalizedTime(new Date().toISOString())});if(result.accountSetup?.account){setTimeout(()=>openMailAccountForm(result.accountSetup.account),0)}}catch(e){if(displayAttachments.length)h[h.length-1].attachmentStatus=text('发送失败','Failed');h.push({role:'agent',text:`${text('调用失败','Request failed')}: ${e.message}`,error:true,time:formatLocalizedTime(new Date().toISOString())})}finally{state.agentChatPending[id]=false;delete state.agentChatControllers[id];refreshMailAgentChat()}}
// Keep the current non-secret account draft attached to follow-up setup
// messages. The backend merges it with newly recognized fields and returns
// the updated draft for the same account.
function redactMailAgentCredentialMessage(value){return String(value||'').replace(/((?:密码|授权码|password|passcode|authorization\s+code)\s*(?:是|为|[:：=])\s*)[^\s,，。；;]+/gi,'$1[已隐藏]')}
async function sendMailAgentMessage(provided=''){
  const input=document.getElementById('mailChatInput'),id='mail_reader';
  if(state.agentChatPending[id])return;
  if(state.agentChatHistoryLoading[id]){
    toast(text('正在读取历史消息','Loading message history'),text('历史消息读取完成后即可发送。','You can send a message once history loading is complete.'),'warning');
    return;
  }
  const message=String(provided||input?.value||'').trim();
  if(!message){toast(text('请输入消息','Enter a message'),text('消息不能为空。','Message cannot be empty.'),'warning');return}
  if(!state.modelConfigured){toast(text('请先配置模型','Configure a model first'),text('邮箱智能体需要先在模型设置中配置并测试可用模型。','Configure and test an available model in Model settings first.'),'warning');return}
  if(blockOpenClawCapability('mail-chat')){input?.focus();return}
  const safeMessage=redactMailAgentCredentialMessage(message),credentialRedacted=safeMessage!==message;
  const attachments=state.chatAttachmentsByAgent[id]||[],payloadAttachments=payloadChatAttachments(attachments),displayAttachments=cloneChatAttachments(attachments),history=state.agentChats[id]||(state.agentChats[id]=[]);
  state.chatAttachmentsByAgent[id]=[];
  const requestID=`mail-${Date.now()}-${Math.random().toString(16).slice(2)}`;
  const userMessage={role:'user',text:safeMessage,attachments:displayAttachments,attachmentStatus:displayAttachments.length?text('正在提交给 OpenClaw','Submitting to OpenClaw'):'',time:formatLocalizedTime(new Date().toISOString()),mailRequestID:requestID};
  history.push(userMessage);
  if(input&&!provided){input.value='';state.mailAgentChatDraft=''}
  const c=new AbortController();state.agentChatControllers[id]=c;state.agentChatPending[id]=true;refreshMailAgentChat();
  try{
    const model=normalizeAgentMessageModel(agentSelectedModel(id));
    // Email Agent always permits the already configured web-query capability.
    // The UI no longer exposes this as a per-message setting.
    const body={message:safeMessage,attachments:payloadAttachments,sessionKey:'a100-mail-reader',lang:state.lang,internetSearch:true};
    if(state.mailAgentSetupDraft?.id)body.accountDraft={...state.mailAgentSetupDraft};
    if(model)body.model=model;
    const result=await apiFetch('/api/v1/mail-agent/chat',{method:'POST',signal:c.signal,body:JSON.stringify(body)});
    const current=state.agentChats[id]||(state.agentChats[id]=[]);
    const visibleUser=current.find(item=>item?.mailRequestID===requestID);
    if(visibleUser)visibleUser.attachmentStatus=displayAttachments.length?text('已随消息提交给 OpenClaw','Attachments submitted to OpenClaw'):'';
    else current.push(userMessage);
    current.push({role:'agent',text:result.text||text('OpenClaw 未返回文本内容。','OpenClaw returned no text.'),time:formatLocalizedTime(new Date().toISOString())});
    if(result.accountSetup?.account){state.mailAgentSetupDraft={...result.accountSetup.account};setTimeout(()=>openMailAccountForm(result.accountSetup.account),0)}
    if(credentialRedacted){h.push({role:'agent',text:text('检测到聊天中包含密码或授权码，内容已隐藏。请在邮箱账号配置框的安全凭据区域填写，不要在聊天中发送。','A password or authorization code was detected and hidden. Enter it in the secure credential area of the mail account form instead of sending it in chat.'),time:formatLocalizedTime(new Date().toISOString())})}
  }catch(e){
    const current=state.agentChats[id]||(state.agentChats[id]=[]);
    const visibleUser=current.find(item=>item?.mailRequestID===requestID);
    if(visibleUser&&displayAttachments.length)visibleUser.attachmentStatus=text('发送失败','Failed');
    else if(!visibleUser)current.push(userMessage);
    const providerCapacityError=e?.code==='MODEL_TOKEN_PLAN_LIMIT'||e?.code==='MODEL_QUOTA_EXHAUSTED';
    current.push({role:'agent',text:providerCapacityError?e.message:`${text('调用失败','Request failed')}: ${e.message}`,error:true,time:formatLocalizedTime(new Date().toISOString())});
  }finally{
    const visibleUser=(state.agentChats[id]||[]).find(item=>item?.mailRequestID===requestID);
    if(visibleUser)delete visibleUser.mailRequestID;
    state.agentChatPending[id]=false;
    if(state.agentChatControllers[id]===c)delete state.agentChatControllers[id];
    refreshMailAgentChat();
  }
}
function removeMailChatAttachment(index){const list=state.chatAttachmentsByAgent.mail_reader||[],[attachment]=list.splice(Number(index),1);if(attachment?.previewUrl)URL.revokeObjectURL(attachment.previewUrl);refreshMailAgentChat()}
function stopMailAgentMessage(){state.agentChatControllers.mail_reader?.abort()}

function wireChatInput(index) {
  const input = document.getElementById('chatInput');
  input?.addEventListener('keydown', event => {
    if (event.key === 'Enter' && !event.shiftKey && !event.isComposing) {
      event.preventDefault();
      void sendAgentMessage(index);
    }
  });
  document.getElementById('chatModelSelect')?.addEventListener('change', event=>{
    const agentID = agentIDs[index];
    const selected = normalizeAgentMessageModel(event.target.value);
    if (selected) state.agentModelSelections[agentID]=selected;
    else delete state.agentModelSelections[agentID];
    void savePreferences();
  });
  document.getElementById('chatImageInput')?.addEventListener('change', event=>void uploadChatAttachment(event.target.files?.[0], index));
  document.getElementById('chatFileInput')?.addEventListener('change', event=>void uploadChatAttachment(event.target.files?.[0], index));
  const box = document.getElementById('chatMessages');
  box?.addEventListener('scroll', () => {
    const distance = box.scrollHeight - box.scrollTop - box.clientHeight;
    state.agentChatAtBottom[agentIDs[index]] = distance < 40;
  }, {passive:true});
  input?.focus();
}

async function assistantQueueNotice(index) {
  try {
    const status = await apiFetch('/api/v1/assistant/queue');
    const running = Array.isArray(status.running) ? status.running : [];
    const limit = Number(status.limit || 2);
    if (limit > 0 && running.length >= limit) {
      const names = running.map(item=>item.name||item.agentId||'Agent 任务').filter(Boolean).slice(0, limit);
      const agentName = agents[index]?.[0] || agentIDs[index] || '当前 Agent';
      return {
        names,
        message: `前面已有 ${names.join('、')} 正在运行，${agentName} 会进入排队队列，可能稍慢。`,
      };
    }
  } catch {
    return null;
  }
  return null;
}

function markAgentProgressQueued(agentID, index, notice) {
  if (!notice?.message) return;
  const progress = state.agentChatProgress[agentID];
  if (!progress) return;
  progress.detail = notice.message;
  if (!progress.steps?.some(step=>step.key === 'queue')) {
    progress.steps = [{key:'queue',label:'排队等待',status:'active',detail:notice.message,data:notice.names?.join('\n')||''}, ...(progress.steps||[])];
  }
  progress.index = 0;
  refreshAgentChat(index);
}

async function uploadChatAttachment(file,index) {
  if(!file)return;
  const agentID = agentIDs[index];
  if(file.size>25*1024*1024){toast('附件过大','单个附件不能超过 25 MB。','warning');return;}
  const form=new FormData();
  form.append('file',file);
  try {
    const data=await apiFetch('/api/v1/assistant/attachments',{method:'POST',body:form});
    const attachment = data.attachment || {};
    attachment.localId = `att-${Date.now()}-${Math.random().toString(16).slice(2)}`;
    attachment.previewUrl = file.type.startsWith('image/') ? URL.createObjectURL(file) : '';
    attachment.status = '已上传到 A100 Private AI Assistant，待随消息发送';
    if (!state.chatAttachmentsByAgent[agentID]) state.chatAttachmentsByAgent[agentID] = [];
    state.chatAttachmentsByAgent[agentID].push(attachment);
    refreshAgentChat(index);
  } catch(error) { toast('附件上传失败',error.message,'warning'); }
}

async function showAgentChat(index,prompt='') {
  const a=agents[index];
  const agentID = agentIDs[index];
  state.activeAgentChatID = agentID;
  state.agentChatAtBottom[agentID] = true;
  openModal({title:a[0],eyebrow:`OpenClaw Agent / ${agentIDs[index]}`,wide:true,dismissOnBackdrop:false,body:renderAgentChatBody(index)});
  wireChatInput(index);
  requestAnimationFrame(()=>scrollAgentChatToBottom(agentID));
  void loadAgentChatHistory(index);
  if (!state.openClawModels && !state.openClawModelsLoading) {
    void loadOpenClawModels(true).then(() => {
      if (document.getElementById('modalBody')) refreshAgentChat(index);
    });
  } else if (!state.openClawModelsLoading && state.page === 'agents') {
    void loadOpenClawModels().then(() => {
      if (document.getElementById('modalBody')) refreshAgentChat(index);
    });
  }
  if (prompt) setTimeout(()=>void sendAgentMessage(index,prompt),0);
}

function refreshAgentChat(index, options={}) {
  const agentID = agentIDs[index];
  if (state.activeAgentChatID && state.activeAgentChatID !== agentID) return;
  if (!document.getElementById('modalBody')) return;
  const previous = document.getElementById('chatMessages');
  const previousTop = previous?.scrollTop || 0;
  const wasAtBottom = previous ? (previous.scrollHeight - previous.scrollTop - previous.clientHeight < 40) : true;
  document.getElementById('modalBody').innerHTML = renderAgentChatBody(index);
  applyIcons();
  wireChatInput(index);
  const box = document.getElementById('chatMessages');
  if (!box) return;
  const shouldStick = Boolean(options.forceBottom || wasAtBottom || state.agentChatAtBottom[agentID] !== false);
  if (shouldStick) {
    box.scrollTop = box.scrollHeight;
    state.agentChatAtBottom[agentID] = true;
    requestAnimationFrame(()=>scrollAgentChatToBottom(agentID));
  } else {
    box.scrollTop = previousTop;
    state.agentChatAtBottom[agentID] = false;
  }
}

function scrollAgentChatToBottom(agentID) {
  const box = document.getElementById('chatMessages');
  if (!box) return;
  box.scrollTop = box.scrollHeight;
  state.agentChatAtBottom[agentID] = true;
}

function isAbortError(error) {
  return error?.name === 'AbortError' || /abort|aborted|cancel/i.test(String(error?.message || ''));
}

function historyMessageTime(value) {
  return formatLocalizedDateTime(value);
}

function normalizeAgentHistoryMessage(message={}) {
  const role = message.role === 'user' ? 'user' : 'agent';
  const error = Boolean(message.error);
  return {
    role,
    text: String(message.text || '').trim() || (error ? `OpenClaw 调用失败：${message.error}` : 'OpenClaw 未返回文本内容。'),
    error,
    retry: message.retry || '',
    pipeline: Array.isArray(message.pipeline) ? message.pipeline : [],
    totalDurationMs: Number(message.totalDurationMs || 0),
    sources: Array.isArray(message.sources) ? message.sources : [],
    model: message.model || '',
    provider: message.provider || '',
    time: historyMessageTime(message.createdAt),
  };
}

async function loadAgentChatHistory(index) {
  const agentID = agentIDs[index];
  if (state.agentChatHistoryLoaded[agentID] || state.agentChatHistoryLoading[agentID]) return;
  state.agentChatHistoryLoading[agentID] = true;
  refreshAgentChat(index, {forceBottom:true});
  try {
    const data = await apiFetch(`/api/v1/assistant/history?agentId=${encodeURIComponent(agentID)}&sessionKey=${encodeURIComponent(`sta100-${agentID}`)}&limit=200`);
    const persisted = (data.messages || []).map(normalizeAgentHistoryMessage).filter(message=>message.text);
    const current = state.agentChats[agentID] || [];
    const existingKeys = new Set(persisted.map(message=>`${message.role}|${message.text}|${message.time}`));
    const pending = current.filter(message=>!existingKeys.has(`${message.role}|${message.text}|${message.time}`));
    state.agentChats[agentID] = persisted.concat(pending);
    state.agentChatHistoryLoaded[agentID] = true;
    state.agentChatHistoryLoading[agentID] = false;
    refreshAgentChat(index, {forceBottom:true});
  } catch (error) {
    state.agentChatHistoryLoading[agentID] = false;
    state.agentChatHistoryLoaded[agentID] = true;
    refreshAgentChat(index, {forceBottom:true});
    toast('历史消息读取失败', error.message, 'warning');
  }
}

function cloneChatAttachments(attachments=[]) {
  return attachments.map(attachment=>({
    name: attachment.name,
    path: attachment.path,
    mime: attachment.mime,
    size: attachment.size,
    previewUrl: attachment.previewUrl || '',
    localId: attachment.localId || '',
  }));
}

function payloadChatAttachments(attachments=[]) {
  return attachments.map(attachment=>({
    name: attachment.name,
    path: attachment.path,
    mime: attachment.mime,
    size: attachment.size,
  }));
}

function removeChatAttachment(index, attachmentIndex) {
  const agentID = agentIDs[index];
  const attachments = state.chatAttachmentsByAgent[agentID] || [];
  const [attachment] = attachments.splice(Number(attachmentIndex), 1);
  if (attachment?.previewUrl) URL.revokeObjectURL(attachment.previewUrl);
  refreshAgentChat(Number(index || 0));
}

function startAgentProgress(agentID,index,hasAttachments=false,startedAt=Date.now()) {
  stopAgentProgress(agentID);
  const steps = chatProgressSteps
    .filter(([key])=>hasAttachments || key !== 'attachments')
    .map(([key,label])=>({key,label}));
  state.agentChatProgress[agentID] = {index:0,status:'running',steps,startedAt,detail:'正在读取当前 Agent 已同步知识库上下文'};
  refreshAgentChat(index);
  chatProgressTimers[agentID] = window.setInterval(()=>{
    const progress = state.agentChatProgress[agentID];
    if (!progress || progress.status !== 'running') return;
    const maxIndex = Math.max(0, progress.steps.length - 2);
    progress.index = Math.min(maxIndex, Number(progress.index || 0) + 1);
    progress.detail = progress.steps[progress.index]?.label ? `${progress.steps[progress.index].label}处理中...` : 'OpenClaw 正在处理';
    const status = document.getElementById('chatStatus');
    if (status && state.activeAgentChatID === agentID && status.dataset.agent === agentID) {
      status.innerHTML = renderAgentChatProgress(agentID);
      applyIcons();
    }
  }, 1800);
}

function stopAgentProgress(agentID) {
  if (chatProgressTimers[agentID]) {
    window.clearInterval(chatProgressTimers[agentID]);
    delete chatProgressTimers[agentID];
  }
}

function finishAgentProgress(agentID,index,result,errorMessage='',startedAt=0) {
  stopAgentProgress(agentID);
  const failed = Boolean(errorMessage);
  const previous = state.agentChatProgress[agentID] || {};
  const startMs = Number(startedAt || previous.startedAt || 0);
  const elapsedSeconds = startMs ? Math.max(1, Math.ceil((Date.now() - startMs) / 1000)) : 0;
  const pipeline = Array.isArray(result?.pipeline) && result.pipeline.length ? result.pipeline.map(normalizePipelineStage) : null;
  const steps = pipeline ? pipeline.map(stage=>({key:stage.key,label:stage.label,detail:stage.detail,reason:stage.reason,durationMs:stage.durationMs,status:stage.status,data:stage.data})) : (previous.steps || chatProgressSteps.map(([key,label])=>({key,label})));
  const failedIndex = pipeline ? Math.max(0,pipeline.findIndex(stage=>stage.status==='failed')) : -1;
  state.agentChatProgress[agentID] = {
    steps,
    index: failed ? (failedIndex >= 0 ? failedIndex : Math.max(0,steps.length-1)) : Math.max(0,steps.length-1),
    status: failed ? 'failed' : 'done',
    elapsedSeconds,
    detail: failed ? errorMessage : 'OpenClaw 已返回结果，消息已完成汇总',
  };
  refreshAgentChat(index);
  window.setTimeout(() => {
    const current = state.agentChatProgress[agentID];
    if (current && (current.status === 'failed' || current.status === 'done')) {
      delete state.agentChatProgress[agentID];
      if (state.activeAgentChatID === agentID) refreshAgentChat(index);
    }
  }, 5000);
}

async function sendAgentMessage(index, providedMessage='') {
  const input = document.getElementById('chatInput');
  const agentID = agentIDs[index];
  if (state.agentChatPending[agentID]) {
    toast('上一条消息仍在处理','请等待当前回复完成后再发送下一条消息，或点击停止取消当前调用。','warning');
    input?.focus();
    return;
  }
  const message = String(providedMessage || input?.value || '').trim();
  if (!message) {
    toast('请输入消息','消息不能为空。','warning');
    input?.focus();
    return;
  }
  if (message.length > 32768) {
    toast('消息过长','单次消息最多 32,768 个字符。','warning');
    return;
  }
  if (blockOpenClawCapability('chat')) {
    input?.focus();
    return;
  }
  const queueNotice = await assistantQueueNotice(index);
  if (queueNotice) toast('Agent 任务已排队', queueNotice.message, 'warning');
  const model = normalizeAgentMessageModel(agentSelectedModel(agentID));
  const sources = ['Agent 知识库'];
  const allowlist = getAgentAllowlist(agentID);
  const history = state.agentChats[agentID] || (state.agentChats[agentID] = []);
  const pendingAttachments = state.chatAttachmentsByAgent[agentID] || [];
  const payloadAttachments = payloadChatAttachments(pendingAttachments);
  const displayAttachments = cloneChatAttachments(pendingAttachments);
  state.chatAttachmentsByAgent[agentID] = [];
  const userMessage = {role:'user',text:message,sources,attachments:displayAttachments,attachmentStatus:displayAttachments.length?'正在提交给 OpenClaw':'',time:formatLocalizedTime(new Date().toISOString())};
  history.push(userMessage);
  state.agentChatAtBottom[agentID] = true;
  if (input && !providedMessage) input.value = '';
  const requestStartedAt = Date.now();
  state.agentChatPending[agentID] = true;
  const controller = new AbortController();
  state.agentChatControllers[agentID] = controller;
  startAgentProgress(agentID,index,payloadAttachments.length>0,requestStartedAt);
  markAgentProgressQueued(agentID,index,queueNotice);
  refreshAgentChat(index, {forceBottom:true});
  applyIcons();
  try {
    const requestBody = {page:'agents',feature:'agent-chat',message,attachments:payloadAttachments,sessionKey:`sta100-${agentID}`,context:{targetAgent:agentID,allowlist,lang:state.lang}};
    if (model) requestBody.model = model;
    const result = await apiFetch('/api/v1/assistant/query', {method:'POST', signal:controller.signal, body:JSON.stringify(requestBody)});
    if (result.queue?.queued && result.queue.message) toast('Agent 排队后已开始执行', result.queue.message, 'warning');
    userMessage.attachmentStatus = displayAttachments.length ? `已随消息提交给 OpenClaw（${result.attachments?.length || displayAttachments.length} 个附件）` : '';
    applyTokenUsage(result.tokenUsage);
    history.push({role:'agent',text:result.text || 'OpenClaw 未返回文本内容。',sources:result.usedAgents||[],pipeline:result.pipeline||[],totalDurationMs:result.totalDurationMs||0,time:formatLocalizedTime(new Date().toISOString())});
    finishAgentProgress(agentID,index,result,'',requestStartedAt);
  } catch (error) {
    userMessage.attachmentStatus = displayAttachments.length ? '发送失败' : '';
    const aborted = isAbortError(error) || controller.signal.aborted;
    const text = aborted ? '当前 Agent 调用已停止。' : `调用失败：${error.message}`;
    history.push({role:'agent',text,error:!aborted,retry:aborted?'':message,sources,pipeline:[{stage:'openclaw-agent',status:aborted?'cancelled':'failed',detail:aborted?'用户主动停止当前 Agent 调用':error.message}],time:formatLocalizedTime(new Date().toISOString())});
    finishAgentProgress(agentID,index,null,aborted?'已停止当前 Agent 调用':error.message,requestStartedAt);
    if (aborted) toast('已停止当前 Agent 调用','只取消当前智能体本次消息，不影响其它智能体。','success');
  } finally {
    state.agentChatPending[agentID] = false;
    if (state.agentChatControllers[agentID] === controller) delete state.agentChatControllers[agentID];
  }
  refreshAgentChat(index, {forceBottom:true});
}

async function confirmAgentAnswer(index, messageIndex) {
  const agentID = agentIDs[index];
  const history = state.agentChats[agentID] || [];
  const answer = history[Number(messageIndex)];
  if (!answer || answer.role === 'user' || !String(answer.text || '').trim()) return;
  let question = '';
  for (let cursor = Number(messageIndex) - 1; cursor >= 0; cursor--) {
    if (history[cursor]?.role === 'user') { question = history[cursor].text; break; }
  }
  if (!question) { toast('无法入库案例','未找到对应的用户问题。','warning'); return; }
  try {
    await apiFetch('/api/v1/assistant/cases',{method:'POST',body:JSON.stringify({agentId:agentID,title:question,question,answer:answer.text})});
    answer.caseConfirmed = true;
    refreshAgentChat(index);
    toast('案例已入库',`已保存到 ${agentID} 的本机知识库。`,'success');
  } catch(error) { toast('案例入库失败',error.message,'warning'); }
}

function stopAgentMessage(index) {
  const agentID = agentIDs[index];
  const controller = state.agentChatControllers[agentID];
  if (!state.agentChatPending[agentID] || !controller) {
    toast('当前没有可停止的消息','该智能体没有正在调用的消息。','warning');
    return;
  }
  controller.abort();
}

function openAgentAllowlist(index) {
  const agentID = agentIDs[index];
  const domains = getAgentAllowlist(agentID).join('\n');
  openDrawer({title:'联网来源白名单',eyebrow:`${agents[index][0]} / ${agentID}`,body:`<div class="form-field"><label>允许访问的域名</label><textarea class="textarea allowlist-editor" id="agentAllowlist" maxlength="2000" placeholder="每行一个域名，不含协议和路径">${escapeHTML(domains)}</textarea><small>每行一个域名，例如 eur-lex.europa.eu。禁止填写 http://、路径、端口或通配符。</small></div><div class="source-policy-note">${icon('info')}当前白名单会作为来源约束提交给 Agent；联网工具接入后还需在工具调用层执行同一白名单，形成强制访问边界。</div><div class="inline-actions" style="margin-top:16px"><button class="button" data-action="close-drawer">取消</button><button class="button primary" data-action="save-agent-allowlist" data-agent="${index}">${icon('check')}保存白名单</button></div>`});
}

async function saveAgentAllowlist(index) {
  const agentID = agentIDs[index];
  const domains = formText('agentAllowlist').split(/\r?\n/).map(v=>v.trim().toLowerCase()).filter(Boolean);
  const validDomain = /^(?=.{1,253}$)(?:[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z]{2,63}$/;
  if (!domains.length) {
    toast('白名单不能为空','如不需要联网，请在聊天窗口取消勾选“联网检索”。','warning');
    return;
  }
  const invalid = domains.find(domain=>!validDomain.test(domain));
  if (invalid) {
    toast('域名格式无效',`${invalid} 不是有效域名，请勿填写协议、端口或路径。`,'warning');
    return;
  }
  state.agentInternetAllowlists[agentID] = [...new Set(domains)];
  try { await savePreferences(); localStorage.removeItem('sta100-agent-allowlists'); closeDrawer(); toast('白名单已保存',`${agents[index][0]} 允许 ${state.agentInternetAllowlists[agentID].length} 个联网来源。`); }
  catch(error) { toast('白名单保存失败',error.message,'warning'); }
}

function newCustomerForm(customer) {
  const c=customer||{};
  const selectedCountry = c.country || '德国';
  const selectedCity = c.city || (cityOptions(selectedCountry)[0]?.value || '');
  state.formContext = { type: 'customer', id: c.id || '' };
  openModal({title:customer?'编辑客户':'新建客户',eyebrow:'客户档案',body:`<div class="form-grid"><div class="form-field full"><label>从名片或照片识别</label><button class="upload-zone" data-action="mock-ocr" style="min-height:92px">${icon('scan-line')}<span>选择图片后识别并填充字段</span></button></div><div class="form-section"><h3>基本信息</h3><p>列表字段可配置，详情页保留全部字段。</p></div>${inputField('客户名称',c.name||'',true,false,'text','customerName')}${selectField('客户类型',customerTypeOptions(),false,'customerTypeForm',c.type||'Customer')}${inputField('主电话',c.phone||'',true,false,'tel','customerPhone')}${inputField('网站',c.website||'',false,false,'url','customerWebsite')}${selectField('国家',countryOptions(),false,'customerCountryForm',selectedCountry)}${selectField('城市',cityOptions(selectedCountry),false,'customerCity',selectedCity)}${inputField('联系人',c.contact||'',false,false,'text','customerContact')}${inputField('联系邮箱',c.email||'',false,false,'email','customerEmail')}${selectField('评级',customerRatingOptions(),false,'customerRating',c.rating||'Prospect')}${selectField('来源',['展会','电话','朋友介绍','拜访','互联网线索','客户转介绍','线索','其它'],false,'customerSource',c.source||'其它')}${inputField('负责人',c.owner||'Donald',false,false,'text','customerOwner')}${inputField('描述',c.description||'',false,true,'text','customerDescription')}${customer?`<div class="form-section"><h3>历史沟通记录</h3><p>沟通记录独立保存且只能追加，编辑客户不会覆盖历史。</p></div><div class="form-field full"><button type="button" class="button" data-action="customer-communications" data-id="${escapeAttr(c.id)}">${icon('messages-square')}查看或新增沟通记录</button></div>`:''}</div>`,footer:formFooter(customer?'保存修改':'创建客户','save-customer')});
}

async function customerDetail(id, tab='overview') {
  const c=customers.find(x=>x.id===id);
  if (!c) return;
  const tabs = [['overview','概览'],['contacts','联系人'],['quotes','报价单'],['orders','订单'],['documents','单据'],['activity','沟通记录']];
  const tabBar = `<div class="tabs">${tabs.map(([key,label])=>`<button class="${tab===key?'active':''}" data-customer-tab="${key}" data-customer-id="${escapeAttr(c.id)}">${label}</button>`).join('')}</div>`;
  const relatedQuotes = quotes.filter(q=>q.customer===c.name);
  const relatedOrders = orders.filter(o=>o.customer===c.name);
  const relatedDocuments = documents.filter(d=>d.customer===c.name);
  if (tab === 'activity' && !Array.isArray(state.customerCommunications[id])) {
    try {
      const result = await apiFetch(`/api/v1/accounts/${encodeURIComponent(id)}/communications`);
      state.customerCommunications[id] = result.items || [];
    } catch (error) {
      toast('沟通记录加载失败',error.message,'warning');
      state.customerCommunications[id] = [];
    }
  }
  const communications = state.customerCommunications[id] || [];
  let content = '';
  if (tab === 'quotes') content = `<div class="related-list">${relatedQuotes.map(q=>`<button class="related-record" data-action="quote-detail" data-id="${escapeAttr(q.id)}"><span>${icon('file-text')}<strong>${escapeHTML(q.id)}</strong></span><span>${escapeHTML(q.subject)}</span><span>${escapeHTML(q.value)}</span>${badge(q.status)}</button>`).join('') || `<div class="empty-state"><p>暂无关联报价单</p></div>`}</div>`;
  else if (tab === 'orders') content = `<div class="related-list">${relatedOrders.map(o=>`<button class="related-record" data-action="order-detail" data-id="${escapeAttr(o.id)}"><span>${icon('package')}<strong>${escapeHTML(o.id)}</strong></span><span>${escapeHTML(o.products)}</span><span>${escapeHTML(o.value)}</span>${badge(o.status)}</button>`).join('') || `<div class="empty-state"><p>暂无关联订单</p></div>`}</div>`;
  else if (tab === 'documents') content = `<div class="related-list">${relatedDocuments.map(d=>`<button class="related-record" data-action="document-detail" data-id="${escapeAttr(d.id)}"><span>${icon('file-check-2')}<strong>${escapeHTML(d.id)}</strong></span><span>${escapeHTML(d.order)}</span><span>${escapeHTML(d.template)}</span>${badge(d.status)}</button>`).join('') || `<div class="empty-state"><p>暂无关联单据</p></div>`}</div>`;
  else if (tab === 'contacts') content = `<div class="detail-grid">${[['联系人',c.contact],['电话',c.phone],['邮箱',c.email],['网站',c.website||'未填写'],['国家/城市',`${localizedCountry(c.country)}${c.city?' / '+c.city:''}`],['来源',c.source||'未填写']].map(([l,v])=>`<div class="detail-field"><label>${l}</label><strong>${escapeHTML(v)}</strong></div>`).join('')}</div>`;
  else if (tab === 'activity') content = `<div class="spread communication-head"><div><strong>历史沟通记录</strong><p class="secondary-text">记录只能追加，不能修改或删除。</p></div><button class="button primary small" data-action="new-customer-communication" data-id="${escapeAttr(c.id)}">${icon('message-square-plus')}新增沟通</button></div>${communications.length?`<div class="timeline communication-timeline">${communications.map(item=>`<div class="timeline-item"><div class="spread"><h4>${escapeHTML(item.subject||item.type)}</h4><span class="badge blue">${escapeHTML(item.type)}</span></div><p class="communication-content">${escapeHTML(item.content)}</p><small>${escapeHTML(String(item.occurredAt||'').replace('T',' '))}${item.contact?` · ${escapeHTML(item.contact)}`:''} · 由 ${escapeHTML(item.createdBy)} 记录</small></div>`).join('')}</div>`:`<div class="empty-state panel">${icon('messages-square')}<div><h3>暂无沟通记录</h3><p>新增后将永久保留在本机业务数据库中。</p></div></div>`}`;
  else content = `<div class="detail-grid">${[['客户编号',c.id],['客户类型',localizedCustomerType(c.type)],['国家',localizedCountry(c.country)],['城市',c.city||'未填写'],['评级',localizedCustomerRating(c.rating)],['负责人',c.owner],['主联系人',c.contact],['电话',c.phone],['邮箱',c.email],['来源',c.source||'未填写'],['订单数',String(c.orders)],['累计金额',c.total],['最近更新',c.updated]].map(([l,v])=>`<div class="detail-field"><label>${l}</label><strong>${escapeHTML(v)}</strong></div>`).join('')}</div><div class="divider-title" style="margin:20px 0 14px">最近业务记录</div><div class="filter-row"><button class="button small" data-customer-tab="quotes" data-customer-id="${escapeAttr(c.id)}">报价单 ${relatedQuotes.length}</button><button class="button small" data-customer-tab="orders" data-customer-id="${escapeAttr(c.id)}">订单 ${relatedOrders.length}</button><button class="button small" data-customer-tab="documents" data-customer-id="${escapeAttr(c.id)}">单据 ${relatedDocuments.length}</button></div>`;
  openDrawer({title:c.name,eyebrow:`客户 / ${c.id}`,body:`${tabBar}<div class="spread" style="margin-bottom:14px"><span>${badge(c.rating)}</span><div class="inline-actions"><button class="button small" data-action="edit-customer" data-id="${escapeAttr(c.id)}">${icon('pencil')}编辑</button><button class="button primary small" data-action="new-quote" data-customer="${escapeAttr(c.name)}">${icon('file-plus-2')}新建报价</button><button class="button small" data-action="customer-to-lead" data-id="${escapeAttr(c.id)}">${icon('arrow-left')}转为线索</button><button class="button danger small" data-action="delete-customer" data-id="${escapeAttr(c.id)}">${icon('trash-2')}删除</button></div></div>${content}`});
}

function customerCommunicationForm(customerID) {
  const customer=customers.find(item=>item.id===customerID);
  if(!customer)return;
  closeDrawer();
  const now=new Date(Date.now()-new Date().getTimezoneOffset()*60000).toISOString().slice(0,16);
  openModal({title:'新增沟通记录',eyebrow:`${customer.name} / 只能追加`,body:`<div class="form-grid">${selectField('沟通方式',['电话','邮件','微信','会议','拜访','短信','其它'],false,'communicationType','电话')}${inputField('沟通时间',now,true,false,'datetime-local','communicationOccurredAt')}${inputField('主题','',false,true,'text','communicationSubject')}${inputField('联系人',customer.contact||'',false,true,'text','communicationContact')}<div class="form-field full"><label>沟通内容 <span class="required">*</span></label><textarea class="textarea" id="communicationContent" maxlength="10000" placeholder="记录客户反馈、结论和后续事项"></textarea><small>保存后不可修改或删除，请确认内容准确。</small></div></div>`,footer:`<button class="button" data-action="cancel-customer-communication" data-id="${escapeAttr(customerID)}">取消</button><button class="button primary" data-action="save-customer-communication" data-id="${escapeAttr(customerID)}">${icon('plus')}追加记录</button>`});
}

async function saveCustomerCommunication(customerID) {
  const content=formText('communicationContent');
  const occurredAt=formText('communicationOccurredAt');
  if(!content||!occurredAt){toast('保存失败','沟通时间和沟通内容为必填项。','warning');return;}
  const payload={type:formText('communicationType'),subject:formText('communicationSubject'),content,contact:formText('communicationContact'),occurredAt};
  try {
    const record=await apiFetch(`/api/v1/accounts/${encodeURIComponent(customerID)}/communications`,{method:'POST',body:JSON.stringify(payload)});
    state.customerCommunications[customerID]=[record,...(state.customerCommunications[customerID]||[])];
    closeModal();
    await customerDetail(customerID,'activity');
    toast('沟通记录已追加','该记录已永久保留，不能修改或删除。');
  } catch(error) { toast('沟通记录保存失败',error.message,'warning'); }
}

function supplierCommunicationForm(supplierID) {
  const supplier=suppliers.find(item=>item.id===supplierID);
  if(!supplier)return;
  closeDrawer();
  const now=new Date(Date.now()-new Date().getTimezoneOffset()*60000).toISOString().slice(0,16);
  openModal({title:'新增沟通记录',eyebrow:`${supplier.company} / 只能追加`,body:`<div class="form-grid">${selectField('沟通方式',['电话','邮件','微信','会议','拜访','短信','其它'],false,'supplierCommType','电话')}${inputField('沟通时间',now,true,false,'datetime-local','supplierCommOccurredAt')}${inputField('主题','',false,true,'text','supplierCommSubject')}${inputField('联系人',supplier.contact||'',false,true,'text','supplierCommContact')}<div class="form-field full"><label>沟通内容 <span class="required">*</span></label><textarea class="textarea" id="supplierCommContent" maxlength="10000" placeholder="记录供应商反馈、结论和后续事项"></textarea><small>保存后不可修改或删除，请确认内容准确。</small></div></div>`,footer:`<button class="button" data-action="cancel-supplier-communication" data-id="${escapeAttr(supplierID)}">取消</button><button class="button primary" data-action="save-supplier-communication" data-id="${escapeAttr(supplierID)}">${icon('plus')}追加记录</button>`});
}

async function saveSupplierCommunication(supplierID) {
  const content=formText('supplierCommContent');
  const occurredAt=formText('supplierCommOccurredAt');
  if(!content||!occurredAt){toast('保存失败','沟通时间和沟通内容为必填项。','warning');return;}
  const payload={type:formText('supplierCommType'),subject:formText('supplierCommSubject'),content,contact:formText('supplierCommContact'),occurredAt};
  try {
    const record=await apiFetch(`/api/v1/suppliers/${encodeURIComponent(supplierID)}/communications`,{method:'POST',body:JSON.stringify(payload)});
    state.supplierCommunications[supplierID]=[record,...(state.supplierCommunications[supplierID]||[])];
    closeModal();
    await supplierDetail(supplierID,'activity');
    toast('沟通记录已追加','该记录已永久保留，不能修改或删除。');
  } catch(error) { toast('沟通记录保存失败',error.message,'warning'); }
}

async function newQuoteForm(quote, customerName='') {
  await loadTemplates('quote', true);
  const q=quote||{}; state.formContext={type:'quote',id:q.id||''};
  state.quoteDraftLines = businessLines(q).map(line => ({ ...line, discount: Number(line.discount || 0) }));
  if (!state.quoteDraftLines.length) state.quoteDraftLines = [{ productId: products.find(product => product.status === 'Active')?.id, quantity: 1, unitPrice: moneyNumber(products[0]?.price), discount: 0 }];
  const selectedCustomer = customers.find(c=>!c.archived && c.name === (customerName||q.customer)) || customers.find(c=>!c.archived);
  const templateFields = quoteTemplateFieldDefaults(q, selectedCustomer);
  openModal({title:quote?'编辑报价单':'新建报价单',eyebrow:'报价单 / 标准 PDF 模板',wide:true,body:`<div class="form-grid">${inputField('报价主题',q.subject||'欧洲渠道设备报价',true,false,'text','quoteSubject')}${relationField('关联客户','quoteCustomer',customers.filter(c=>!c.archived).map(c=>c.name),customerName||q.customer||selectedCustomer?.name||'')}${selectField('状态',[{value:'Draft',label:'草稿 Draft'},{value:'Delivered',label:'已发送 Delivered'},{value:'Accepted',label:'已接受 Accepted'},{value:'Rejected',label:'已拒绝 Rejected'}],false,'quoteStatusForm',q.status||'Draft')}${inputField('有效期',q.valid||'2026-09-10',true,false,'date','quoteValid')}${selectField('币种',[{value:'EUR',label:'EUR / 欧元'},{value:'USD',label:'USD / 美元'},{value:'CNY',label:'CNY / 人民币'},{value:'GBP',label:'GBP / 英镑'}],false,'quoteCurrency',q.currency||'EUR')}<div class="form-section"><h3>产品明细</h3><p>产品、库存和默认单价来自产品库；保存后写入报价快照，后续转订单时继续沿用。</p></div><div class="form-field full"><div class="data-wrap"><table class="data-table line-editor-table" style="min-width:820px"><thead><tr><th>产品</th><th>数量</th><th>单价</th><th>折扣 %</th><th>小计</th><th></th></tr></thead><tbody id="quoteLinesBody"></tbody><tfoot><tr><td colspan="4" style="text-align:right">产品小计</td><td><strong id="quoteDraftSubtotal">${formatMoney(quoteDraftSubtotal(),q.currency||'EUR')}</strong></td><td></td></tr><tr><td colspan="4" style="text-align:right">运费</td><td><strong id="quoteDraftFreight">${formatMoney(q.freight||0,q.currency||'EUR')}</strong></td><td></td></tr><tr><td colspan="4" style="text-align:right">税费</td><td><strong id="quoteDraftTax">${formatMoney(q.tax||0,q.currency||'EUR')}</strong></td><td></td></tr><tr><td colspan="4" style="text-align:right"><strong>报价合计（不含税）</strong></td><td><strong id="quoteDraftTotal">${formatMoney(quoteDraftTotal(),q.currency||'EUR')}</strong></td><td></td></tr></tfoot></table></div><button type="button" class="button ghost small" data-action="add-quote-line" style="margin-top:8px">${icon('plus')}添加产品</button></div>${inputField('运费（本单）',q.freight===undefined?'':q.freight,false,false,'number','quoteFreight')}${inputField('税费',q.tax===undefined?'':q.tax,false,false,'number','quoteTax')}${inputField('条款与条件',q.terms||templateFields['quote.paymentTerms'],false,true,'text','quoteTerms')}<div class="form-section full"><h3>标准模板填充字段</h3><p>客户和产品从业务数据实时读取；下面字段来自标准模板默认值，也可针对本张报价单单独调整。</p></div>${inputField('客户国家',templateFields['customer.country'],false,false,'text','quoteCustomerCountry')}${inputField('客户联系人',templateFields['customer.contact'],false,false,'text','quoteCustomerContact')}${inputField('客户邮箱',templateFields['customer.email'],false,false,'email','quoteCustomerEmail')}${inputField('客户地址',templateFields['customer.address'],false,true,'text','quoteCustomerAddress')}${inputField('价格条件',templateFields['quote.priceTerms'],false,false,'text','quotePriceTerms')}${inputField('付款条件',templateFields['quote.paymentTerms'],false,false,'text','quotePaymentTerms')}${inputField('运输说明',templateFields['quote.shipping'],false,false,'text','quoteShipping')}${inputField('目的港/目的地',templateFields['quote.destination'],false,false,'text','quoteDestination')}${inputField('交期',templateFields['quote.leadTime'],false,false,'text','quoteLeadTime')}${inputField('质保',templateFields['quote.warranty'],false,false,'text','quoteWarranty')}${inputField('认证',templateFields['quote.certification'],false,false,'text','quoteCertification')}${inputField('包装',templateFields['quote.packaging'],false,false,'text','quotePackaging')}${inputField('备注',templateFields['quote.note'],false,true,'text','quoteNote')}</div>`,footer:formFooter(quote?'保存修改':'保存草稿','save-quote')});
  renderQuoteDraftLines();
}

function quoteTemplateFieldDefaults(q={}, customer={}) {
  const fields = q.templateFields || {};
  const tpl=state.templates.find(t=>t.kind==='quote'&&t.default) || state.templates.find(t=>t.kind==='quote') || {};
  const defaults=quoteTemplateDefaultValuesJS(tpl.defaultValues);
  const pick = (key, fallback='') => fields[key] || fallback || '';
  return {
    'customer.country': pick('customer.country', customer?.country || ''),
    'customer.contact': pick('customer.contact', customer?.contact || ''),
    'customer.email': pick('customer.email', customer?.email || ''),
    'customer.address': pick('customer.address', customer?.description || ''),
    'quote.priceTerms': pick('quote.priceTerms', defaults['quote.priceTerms']),
    'quote.paymentTerms': pick('quote.paymentTerms', q.terms || defaults['quote.paymentTerms']),
    'quote.shipping': pick('quote.shipping', defaults['quote.shipping']),
    'quote.destination': pick('quote.destination', customer?.city || customer?.country || defaults['quote.destination']),
    'quote.leadTime': pick('quote.leadTime', defaults['quote.leadTime']),
    'quote.warranty': pick('quote.warranty', defaults['quote.warranty']),
    'quote.certification': pick('quote.certification', defaults['quote.certification']),
    'quote.packaging': pick('quote.packaging', defaults['quote.packaging']),
    'quote.note': pick('quote.note', defaults['quote.note']),
  };
}

function syncQuoteTemplateCustomerFields(customerName='') {
  const customer = customers.find(c=>!c.archived && c.name === customerName);
  if (!customer) return;
  const mapping = {
    quoteCustomerCountry: customer.country || '',
    quoteCustomerContact: customer.contact || '',
    quoteCustomerEmail: customer.email || '',
    quoteCustomerAddress: customer.description || '',
    quoteDestination: customer.city || customer.country || '',
  };
  Object.entries(mapping).forEach(([id,value])=>{
    const input = document.getElementById(id);
    if (input && !input.value.trim()) input.value = value;
  });
}

function quoteDetail(id) {
  const q=quotes.find(x=>x.id===id);
  if (!q) return;
  openDrawer({title:q.id,eyebrow:'报价单详情',body:`<div class="spread"><span>${badge(q.status)}</span><div class="inline-actions"><button class="button small" data-action="download-quote" data-id="${escapeAttr(q.id)}">${icon('download')}PDF</button><button class="button primary small" data-action="send-quote-email" data-id="${escapeAttr(q.id)}">${icon('mail')}发送邮件</button><button class="button small" data-action="edit-quote" data-id="${escapeAttr(q.id)}">${icon('pencil')}编辑</button><button class="button danger small" data-action="delete-quote" data-id="${escapeAttr(q.id)}">${icon('trash-2')}删除</button>${q.status==='Accepted'?`<button class="button primary small" data-action="convert-order" data-id="${escapeAttr(q.id)}">${icon('arrow-right')}转为订单</button>`:''}</div></div><div class="detail-grid" style="margin-top:15px">${[['主题',q.subject],['客户',q.customer],['产品',q.products],['总金额',q.value],['有效期',q.valid],['更新时间',q.updated],['负责人',q.owner],['状态',q.status]].map(([l,v])=>`<div class="detail-field"><label>${l}</label><strong>${escapeHTML(v)}</strong></div>`).join('')}</div><div class="divider-title" style="margin:20px 0 14px">状态记录</div><div class="timeline"><div class="timeline-item"><h4>${q.status==='Accepted'?'客户接受报价':'最近更新报价'}</h4><p>${escapeHTML(q.updated || '暂无更新时间')} · ${escapeHTML(q.owner || '系统')}</p></div><div class="timeline-item"><h4>创建报价草稿</h4><p>产品价格来自默认价格表</p></div></div>`});
}

function newOrderForm(order, quoteId='') {
  const o=order||{}; const quote=quotes.find(q=>q.id===(quoteId||o.quote)); state.formContext={type:'order',id:o.id||''};
  state.orderDraftLines = quote ? quoteLinesToOrder(businessLines(quote)) : businessLines(o);
  if (!state.orderDraftLines.length) { const product=products.find(item=>item.status==='Active')||products[0]; state.orderDraftLines=[{productId:product.id,quantity:1,unitPrice:moneyNumber(product.price)}]; }
  openModal({title:order?'编辑订单':'新建订单',eyebrow:'订单 / 草稿',wide:true,body:`<div class="form-grid">${selectField('来源方式',[{value:'从已接受报价创建',label:'从已接受报价创建'},{value:'手动创建',label:'手动创建'}],false,'orderSource',quote?'从已接受报价创建':(order?.quote?'从已接受报价创建':'手动创建'))}${relationField('关联报价','orderQuote',quotes.map(q=>`${q.id} · ${q.customer}`),quote?`${quote.id} · ${quote.customer}`:(o.quote?`${o.quote} · ${o.customer||''}`:''))}${relationField('客户','orderCustomer',customers.filter(c=>!c.archived).map(c=>c.name),o.customer||quote?.customer||customers.find(c=>!c.archived)?.name||'')}${selectField('状态',[{value:'Draft',label:'草稿 Draft'},{value:'Confirmed',label:'已确认 Confirmed'},{value:'Paid',label:'已付款 Paid'},{value:'Production',label:'生产中 Production'},{value:'Shipped',label:'已发运 Shipped'},{value:'Completed',label:'已完成 Completed'},{value:'Cancelled',label:'已取消 Cancelled'}],false,'orderStatusForm',o.status||'Confirmed')}${inputField('客户 PO 号',o.po||'',false,false,'text','orderPO')}${inputField('预计交付日期',o.delivery||'2026-09-15',true,false,'date','orderDelivery')}${selectField('贸易条款',[{value:'FOB Shenzhen',label:'FOB Shenzhen'},{value:'CIF Hamburg',label:'CIF Hamburg'},{value:'DAP Customer',label:'DAP Customer'}],false,'orderTerms',o.terms||'FOB Shenzhen')}<div class="form-section"><h3>订单明细</h3><p>产品选择、数量、库存和成交单价均来自产品库；保存为订单明细快照，生成单据时继续读取本快照。</p></div><div class="form-field full"><div class="data-wrap"><table class="data-table line-editor-table" style="min-width:820px"><thead><tr><th>产品</th><th>数量</th><th>成交单价</th><th>小计</th><th></th></tr></thead><tbody id="orderLinesBody"></tbody><tfoot><tr><td colspan="3" style="text-align:right"><strong>订单合计</strong></td><td><strong id="orderDraftTotal">${formatMoney(orderDraftTotal())}</strong></td><td></td></tr></tfoot></table></div><button type="button" class="button ghost small" data-action="add-order-line" style="margin-top:8px">${icon('plus')}添加产品</button></div></div>`,footer:formFooter(order?'保存修改':'创建订单','save-order')});
  renderOrderDraftLines();
}

function orderDetail(id) {
  const o=orders.find(x=>x.id===id);
  if (!o) return;
  openDrawer({title:o.id,eyebrow:'订单详情',body:`<div class="spread"><span>${badge(o.status)}</span><div class="inline-actions"><button class="button primary small" data-action="send-order-email" data-id="${escapeAttr(o.id)}">${icon('mail')}发送邮件</button><button class="button small" data-action="edit-order" data-id="${escapeAttr(o.id)}">${icon('pencil')}编辑</button><button class="button danger small" data-action="delete-order" data-id="${escapeAttr(o.id)}">${icon('trash-2')}删除</button><button class="button primary small" data-action="generate-docs" data-id="${escapeAttr(o.id)}">${icon('files')}生成单据</button></div></div><div class="detail-grid" style="margin-top:15px">${[['客户',o.customer],['来源报价',o.quote||'手动创建'],['产品明细数',String(businessLines(o).length)],['订单金额',o.value],['预计交付',o.delivery],['更新时间',o.updated],['状态',o.status]].map(([l,v])=>`<div class="detail-field"><label>${l}</label><strong>${escapeHTML(v)}</strong></div>`).join('')}</div><div class="divider-title" style="margin:20px 0 14px">订单产品明细</div>${detailLinesTable(businessLines(o),true)}<div class="divider-title" style="margin:20px 0 14px">订单流转</div><div class="timeline"><div class="timeline-item"><h4>${o.status==='Shipped'?'已发运':'当前阶段：'+o.status}</h4><p>${escapeHTML(o.updated || '暂无更新时间')} · 状态由本系统业务操作维护</p></div><div class="timeline-item"><h4>订单确认</h4><p>客户、产品与交付信息已保存为订单快照</p></div><div class="timeline-item"><h4>${o.quote?'报价转订单':'手动创建订单'}</h4><p>${o.quote?`${escapeHTML(o.quote)} · 保留完整来源`:'直接从产品库选择产品'}</p></div></div>`});
}

function emailDefaultBody(kind, record, language='en') {
  const customer=customers.find(c=>!c.archived&&c.name===record.customer)||{};
  const number=record.id||''; const amount=record.value||''; const date=record.updated||new Date().toISOString().slice(0,10);
  if (language==='zh') return `尊敬的 ${customer.name||record.customer}，\n\n感谢您的支持。附件为 ${kind==='quote'?'报价单':'订单及相关单据'}，请查收。\n\n单据号：${number}\n金额：${amount}\n日期：${date}\n\n如有任何问题，请与我们联系。\n\n此致\nStratronix\nStratronix Technology (Shenzhen) Company, Limited`;
  return `Dear ${customer.name||record.customer},\n\nThank you for your business. Please find attached your ${kind==='quote'?'quotation':'order documents'} for review, printing and download.\n\n${kind==='quote'?'Quotation':'Order'} No. ${number}\nAmount ${amount}\nDate ${date}\n\nPlease contact us if you have any questions.\n\nRegards,\nStratronix\nStratronix Technology (Shenzhen) Company, Limited`;
}

function emailAddressList(id) {
  return formText(id).split(/[;,，\s]+/).map(item => item.trim()).filter(Boolean);
}

async function sendEmailMessage(button) {
  const payload = {to: emailAddressList('emailComposeTo'), cc: emailAddressList('emailComposeCc'), subject: formText('emailComposeSubject'), body: formText('emailComposeBody')};
  if (!payload.to.length || !payload.subject || !payload.body) {
    toast(text('邮件内容不完整','Email is incomplete'), text('请填写收件人、主题和正文。','Fill in recipient, subject and body.'), 'warning');
    return;
  }
  button.disabled = true;
  button.innerHTML = `${icon('loader-circle')}${text('发送中','Sending')}`;
  applyIcons();
  try {
    const result = await apiFetch('/api/v1/email/send', {method:'POST', body:JSON.stringify(payload)});
    toast(text('邮件已发送','Email sent'), result.message || text('已通过 SMTP 投递。','Delivered through SMTP.'), 'success');
  } catch(error) {
    toast(text('邮件发送失败','Email send failed'), error.message, 'warning');
  } finally {
    button.disabled = false;
    button.innerHTML = `${icon('mail-plus')}${text('发送邮件','Send email')}`;
    applyIcons();
  }
}

function openBusinessEmail(kind,id) {
  const record=(kind==='quote'?quotes:orders).find(item=>item.id===id); if(!record)return;
  const customer=customers.find(c=>!c.archived&&c.name===record.customer)||{};
  const relatedDocs=kind==='order'?documents.filter(doc=>doc.order===record.id):[];
  const body=emailDefaultBody(kind,record,'en');
  openModal({title:kind==='quote'?'发送报价单邮件':'发送订单邮件',eyebrow:`${kind==='quote'?'报价单':'订单'} / ${record.id}`,wide:true,body:`<div class="form-grid">${inputField('收件人',customer.email||'',true,false,'email','businessEmailTo')}${inputField('抄送', '',false,false,'text','businessEmailCc')}${selectField('邮件语言',[{value:'en',label:'English'},{value:'zh',label:'中文'}],false,'businessEmailLanguage','en')}${inputField('主题',`${kind==='quote'?'Quotation':'Order'} #${record.id}`,true,false,'text','businessEmailSubject')}<div class="form-field full"><label>邮件正文 <span class="required">*</span></label><textarea class="textarea" id="businessEmailBody" rows="12">${escapeHTML(body)}</textarea></div>${kind==='quote'?`<label class="check-field full"><input type="checkbox" id="businessAttachRecord" checked> 附加当前报价单 PDF</label>`:`<div class="form-field full"><label>附加已生成单据</label><div class="check-list">${relatedDocs.map(doc=>`<label class="check-field"><input type="checkbox" name="businessDocumentId" value="${escapeAttr(doc.id)}" checked> ${escapeHTML(doc.type)} · ${escapeHTML(doc.id)}（PDF）</label>`).join('')||'<small>当前订单尚未生成单据，可先生成 PI、CI、PL、合同或报关单。</small>'}</div></div>`}</div>`,footer:`<button class="button" data-action="open-smtp-settings">${icon('settings')}SMTP 发件配置</button><button class="button" data-action="close-modal">取消</button><button class="button primary" data-action="confirm-business-email" data-kind="${kind}" data-id="${escapeAttr(id)}">${icon('send')}发送</button>`});
}

async function submitBusinessEmail(kind,id,button) {
  const to=formText('businessEmailTo').split(/[;,，\s]+/).filter(Boolean); const cc=formText('businessEmailCc').split(/[;,，\s]+/).filter(Boolean);
  const payload={to,cc,subject:formText('businessEmailSubject'),body:formText('businessEmailBody'),language:formText('businessEmailLanguage'),attachRecord:Boolean(document.getElementById('businessAttachRecord')?.checked),documentIds:[...document.querySelectorAll('input[name="businessDocumentId"]:checked')].map(input=>input.value)};
  if(!to.length||!payload.subject||!payload.body){toast('邮件内容不完整','请填写收件人、主题和正文。','warning');return;}
  button.disabled=true; button.innerHTML=`${icon('loader-circle')}发送中`;applyIcons();
  try { const result=await apiFetch(`/api/v1/${kind==='quote'?'quotes':'orders'}/${encodeURIComponent(id)}/deliver`,{method:'POST',body:JSON.stringify(payload)}); if(kind==='quote'&&result.quote)upsertRecord(quotes,result.quote);if(kind==='order'&&result.order)upsertRecord(orders,result.order);closeModal();renderPage();toast('邮件已发送',result.message||'已通过 SMTP 投递。','success'); } catch(error){button.disabled=false;button.innerHTML=`${icon('send')}发送`;applyIcons();toast('邮件发送失败',error.message,'warning');}
}

function generateDocs(orderId='', document) {
  const d=document||{}; state.formContext={type:'document',id:d.id||''};
  openModal({title:document?'编辑单据':'生成外贸单据',eyebrow:orderId==='all'?'一键生成全套':`订单 / ${orderId||d.order||''}`,body:`<div class="form-grid">${relationField('关联订单','documentOrder',orders.map(o=>`${o.id} · ${o.customer}`),d.order?`${d.order} · ${d.customer}`:orderId&&orderId!=='all'?`${orderId} · ${orders.find(o=>o.id===orderId)?.customer||''}`:'')}${selectField('单据类型',document?['PI','CI','PL','报关单','合同']:['PI','CI','PL','报关单','合同','全套（PI + CI + PL + 报关单 + 合同）'],false,'documentTypeForm',d.type||(orderId==='all'?'全套（PI + CI + PL + 报关单 + 合同）':'PI'))}${selectField('模板版本',['系统内置标准模板'],false,'documentTemplate',d.template||'系统内置标准模板')}${selectField('输出语言',['英文','中文 / 英文双语'],false,'documentLanguage','英文')}<div class="form-section full"><h3>生成方式</h3><p>选择订单和单据类型，系统自动填充字段；下载时选择所需格式。</p></div></div>`,footer:formFooter(document?'保存修改':'生成并预览','save-document')});
}

async function saveCustomer() {
  const name=formText('customerName');
  if (!name || !formText('customerCountryForm')) { toast('保存失败','客户名称和国家为必填项。','warning'); return; }
  const existing=customers.find(c=>c.id===state.formContext?.id);
  const payload={...(existing||{}),name,type:formText('customerTypeForm'),phone:formText('customerPhone'),website:formText('customerWebsite'),country:formText('customerCountryForm'),city:formText('customerCity'),contact:formText('customerContact'),email:formText('customerEmail'),rating:formText('customerRating'),source:formText('customerSource'),owner:formText('customerOwner'),description:formText('customerDescription'),archived:false};
  try {
    const record=await apiFetch(existing?`/api/v1/accounts/${encodeURIComponent(existing.id)}`:'/api/v1/accounts',{method:existing?'PATCH':'POST',body:JSON.stringify(payload)});
    upsertRecord(customers,record); closeModal(); renderPage(); toast(existing?'客户已更新':'客户已创建',`${record.name} 已保存到本地数据库。`);
  } catch(error) { toast('保存失败',error.message,'warning'); }
}

async function saveQuote() {
  const subject=formText('quoteSubject'); const customer=formText('quoteCustomer');
  if (!subject || !customer || !customers.some(c=>c.name===customer&&!c.archived)) { toast('保存失败','请填写主题，并从客户搜索结果中选择有效客户。','warning'); return; }
  if (!state.quoteDraftLines.length || state.quoteDraftLines.some(line => Number(line.quantity) < 1 || Number(line.unitPrice) < 0)) { toast('保存失败','报价至少需要一条有效产品明细，数量和单价不能为负数。','warning'); return; }
  const existing=quotes.find(q=>q.id===state.formContext?.id);
  const currency=formText('quoteCurrency')||'EUR';
  const templateFields={
    'customer.country': formText('quoteCustomerCountry'),
    'customer.contact': formText('quoteCustomerContact'),
    'customer.email': formText('quoteCustomerEmail'),
    'customer.address': formText('quoteCustomerAddress'),
    'quote.priceTerms': formText('quotePriceTerms'),
    'quote.paymentTerms': formText('quotePaymentTerms') || formText('quoteTerms'),
    'quote.shipping': formText('quoteShipping'),
    'quote.destination': formText('quoteDestination'),
    'quote.leadTime': formText('quoteLeadTime'),
    'quote.warranty': formText('quoteWarranty'),
    'quote.certification': formText('quoteCertification'),
    'quote.packaging': formText('quotePackaging'),
    'quote.note': formText('quoteNote'),
  };
  const payload={...(existing||{}),subject,customer,valid:formText('quoteValid'),currency,status:formText('quoteStatusForm')||existing?.status||'Draft',freight:formNumber('quoteFreight'),tax:formNumber('quoteTax'),terms:formText('quoteTerms'),templateId:'',templateFields,lines:state.quoteDraftLines.map(line=>({...line,quantity:Number(line.quantity),unitPrice:Number(line.unitPrice),discount:Number(line.discount||0) }))};
  try {
    const record=await apiFetch(existing?`/api/v1/quotes/${encodeURIComponent(existing.id)}`:'/api/v1/quotes',{method:existing?'PATCH':'POST',body:JSON.stringify(payload)});
    upsertRecord(quotes,record); closeModal(); renderPage(); toast(existing?'报价单已更新':'报价草稿已创建',`${record.id} 已保存到本地数据库。`);
  } catch(error) { toast('保存失败',error.message,'warning'); }
}

async function saveOrder() {
  const customer=formText('orderCustomer'); const quoteValue=formText('orderQuote');
  if (!customer || !customers.some(c=>c.name===customer&&!c.archived)) { toast('保存失败','请从客户搜索结果中选择有效客户。','warning'); return; }
  if (!state.orderDraftLines.length || state.orderDraftLines.some(line => Number(line.quantity) < 1 || Number(line.unitPrice) < 0)) { toast('保存失败','订单至少需要一条有效产品明细，数量和成交单价不能为负数。','warning'); return; }
  const insufficient=state.orderDraftLines.find(line=>Number(line.quantity)>Number(lineProduct(line)?.stock||0));
  if (insufficient) { toast('保存失败',`${lineProduct(insufficient)?.name||'产品'} 数量超过当前库存 ${lineProduct(insufficient)?.stock||0}。`,'warning'); return; }
  const existing=orders.find(o=>o.id===state.formContext?.id);
  const quoteId=quoteValue.split(' · ')[0]||quoteValue;
  const matchedQuote=quotes.find(q=>q.id===quoteId);
  if (quoteId && !matchedQuote) { toast('保存失败','请从报价搜索结果中选择有效报价。','warning'); return; }
  const linkedCustomer = matchedQuote?.customer || customer;
  const payload={...(existing||{}),customer:linkedCustomer,quote:matchedQuote?.id||quoteId,po:formText('orderPO'),delivery:formText('orderDelivery'),terms:formText('orderTerms'),currency:existing?.currency||'EUR',status:formText('orderStatusForm')||existing?.status||'Confirmed',progress:Number(existing?.progress||0),lines:state.orderDraftLines.map(line=>({...line,quantity:Number(line.quantity),unitPrice:Number(line.unitPrice)}))};
  try {
    const record=await apiFetch(existing?`/api/v1/orders/${encodeURIComponent(existing.id)}`:'/api/v1/orders',{method:existing?'PATCH':'POST',body:JSON.stringify(payload)});
    upsertRecord(orders,record); await loadBusinessData(true); closeModal(); renderPage(); toast(existing?'订单已更新':'订单已创建',`${record.id} 已保存，已关联 ${record.lines.length} 个产品明细。`);
  } catch(error) { toast('保存失败',error.message,'warning'); }
}

function refreshCustomerAggregates() {
  customers.forEach(customer => {
    const related = orders.filter(order => order.customer === customer.name && order.status !== 'Cancelled');
    if (!related.length) return;
    customer.orders = related.length;
    customer.total = formatMoney(related.reduce((sum, order) => sum + moneyNumber(order.value), 0), 'EUR');
  });
}

async function saveDocument() {
  const orderValue=formText('documentOrder'); const orderId=orderValue.split(' · ')[0]; const order=orders.find(o=>o.id===orderId);
  if (!order) { toast('保存失败','请从订单搜索结果中选择有效订单。','warning'); return; }
  const existing=documents.find(d=>d.id===state.formContext?.id);
  const type=formText('documentTypeForm');
  const payload={...(existing||{}),type,customer:order.customer,order:order.id,template:formText('documentTemplate'),language:formText('documentLanguage'),status:existing?.status||'Review',lines:businessLines(order),value:order.value};
  try {
    if(!existing&&type.startsWith('全套')){
      const result=await apiFetch(`/api/v1/orders/${encodeURIComponent(order.id)}/documents`,{method:'POST',body:JSON.stringify({types:['PI','CI','PL','报关单','合同'],template:payload.template,language:payload.language})});
      result.items.forEach(record=>upsertRecord(documents,record));closeModal();renderPage();toast('全套单据已生成',`${result.total} 份单据已进入待复核状态。`);return;
    }
    const record=await apiFetch(existing?`/api/v1/documents/${encodeURIComponent(existing.id)}`:'/api/v1/documents',{method:existing?'PATCH':'POST',body:JSON.stringify(payload)});
    upsertRecord(documents,record); closeModal(); renderPage(); toast(existing?'单据已更新':'单据已生成',`${record.id} 已保存为待复核状态。`);
  } catch(error) { toast('保存失败',error.message,'warning'); }
}

async function deleteCustomer(id) {
  const customer=customers.find(c=>c.id===id); if (!customer) return;
  const choice = await confirmChoice({
    title: `删除客户 ${customer.name}`,
    question: `确定要删除客户 "${customer.name}" 吗？`,
    description: '选择"是"：软删除（归档），关联业务记录仍可用于历史查询；选择"否"：硬删除（物理删除），关联业务记录也会被一并清理。',
    yesLabel: '是，软删除',
    noLabel: '否，硬删除',
  });
  if (choice === null) return;
  try {
    await apiFetch(`/api/v1/accounts/${encodeURIComponent(id)}`,{method:'DELETE',body:JSON.stringify({ hardDelete: choice === false })});
    if (choice === false) {
      removeRecord(customers, id);
    } else {
      customer.archived = true;
    }
    closeDrawer();
    renderPage();
    toast(choice === true ? '客户已归档' : '客户已硬删除', choice === true ? '关联业务记录仍然保留，可用于历史查询。' : '客户及其关联业务记录已清理。');
  } catch(error) { toast('删除失败',error.message,'warning'); }
}

function newLeadForm(lead) {
  const l = lead || {};
  state.formContext = { type: 'lead', id: l.id || '' };
  openModal({title: lead ? '编辑线索' : '新建线索', eyebrow: '线索库', body: `<div class="form-grid">${inputField('线索客户名称', l.name || '', true, false, 'text', 'leadName')}${selectField('客户类型', customerTypeOptions(), false, 'leadType', l.type || 'Distributor')}${inputField('国家', l.country || '', true, false, 'text', 'leadCountry')}${inputField('城市', l.city || '', false, false, 'text', 'leadCity')}${inputField('联系人', l.contact || '', false, false, 'text', 'leadContact')}${inputField('电话', l.phone || '', false, false, 'tel', 'leadPhone')}${inputField('邮箱', l.email || '', false, false, 'email', 'leadEmail')}${inputField('官网', l.website || '', false, false, 'url', 'leadWebsite')}${inputField('地址', l.address || '', false, false, 'text', 'leadAddress')}${inputField('业务方向', l.business || '', false, true, 'text', 'leadBusiness')}${inputField('来源', l.source || '', false, false, 'text', 'leadSource')}${inputField('来源链接', l.sourceUrl || '', false, false, 'url', 'leadSourceUrl')}</div>`, footer: formFooter(lead ? '保存修改' : '创建线索', 'save-lead')});
}

async function saveLead() {
  const payload = {
    name: document.getElementById('leadName')?.value?.trim(),
    type: document.getElementById('leadType')?.value,
    country: document.getElementById('leadCountry')?.value?.trim(),
    city: document.getElementById('leadCity')?.value?.trim(),
    contact: document.getElementById('leadContact')?.value?.trim(),
    phone: document.getElementById('leadPhone')?.value?.trim(),
    email: document.getElementById('leadEmail')?.value?.trim(),
    website: document.getElementById('leadWebsite')?.value?.trim(),
    address: document.getElementById('leadAddress')?.value?.trim(),
    business: document.getElementById('leadBusiness')?.value?.trim(),
    source: document.getElementById('leadSource')?.value?.trim(),
    sourceUrl: document.getElementById('leadSourceUrl')?.value?.trim(),
  };
  if (!payload.name) { toast('保存失败', '线索客户名称不能为空', 'warning'); return; }
  try {
    const id = state.formContext.id;
    if (id) {
      const response = await apiFetch(`/api/v1/leads/${encodeURIComponent(id)}`, { method: 'PATCH', body: JSON.stringify(payload) });
      const index = leads.findIndex(l => l.id === id);
      if (index !== -1) leads[index] = { ...leads[index], ...response };
      toast('线索已保存', '变更已写入本地数据库。');
    } else {
      const response = await apiFetch('/api/v1/leads', { method: 'POST', body: JSON.stringify(payload) });
      leads.push(response);
      toast('线索已创建', '新线索已添加到线索库。');
    }
    closeModal();
    renderPage();
  } catch (error) {
    toast('保存失败', error.message, 'warning');
  }
}

async function leadDetail(id, tab='overview') {
  const l = leads.find(x => x.id === id);
  if (!l) return;
  const sourceButton = l.sourceUrl ? `<div class="inline-actions"><button class="button" onclick="window.open('${escapeAttr(l.sourceUrl)}','_blank','noopener,noreferrer')">${icon('external-link')}查看来源</button></div>` : '';
  if (tab === 'activity' && !Array.isArray(state.leadCommunications[id])) {
    try {
      const result = await apiFetch(`/api/v1/leads/${encodeURIComponent(id)}/communications`);
      state.leadCommunications[id] = result.items || [];
    } catch (error) {
      toast('跟进记录加载失败', error.message, 'warning');
      state.leadCommunications[id] = [];
    }
  }
  const tabs = [['overview','概览'],['activity','跟进记录']];
  const tabBar = `<div class="tabs">${tabs.map(([key,label])=>`<button class="${tab===key?'active':''}" data-lead-tab="${key}" data-lead-id="${escapeAttr(l.id)}">${label}</button>`).join('')}</div>`;
  const communications = state.leadCommunications[id] || [];
  const content = tab === 'activity'
    ? `<div class="spread communication-head"><div><strong>历史跟进记录</strong><p class="secondary-text">规则与客户跟进记录一致，只能追加，不能修改或删除。</p></div><button class="button primary small" data-action="new-lead-communication" data-id="${escapeAttr(l.id)}">${icon('message-square-plus')}新增跟进</button></div>${communications.length?`<div class="timeline communication-timeline">${communications.map(item=>`<div class="timeline-item"><div class="spread"><h4>${escapeHTML(item.subject||item.type)}</h4><span class="badge blue">${escapeHTML(item.type)}</span></div><p class="communication-content">${escapeHTML(item.content)}</p><small>${escapeHTML(formatLocalizedDateTime(item.occurredAt)||String(item.occurredAt||''))}${item.contact?` · ${escapeHTML(item.contact)}`:''} · 由 ${escapeHTML(item.createdBy)} 记录</small></div>`).join('')}</div>`:`<div class="empty-state panel">${icon('messages-square')}<div><h3>暂无跟进记录</h3><p>新增后将永久保留，线索与客户互转时会一并复制。</p></div></div>`}`
    : `<div class="detail-grid" style="margin-top:15px">${[['类型', localizedCustomerType(l.type)], ['国家', localizedCountry(l.country)], ['城市', l.city], ['联系人', l.contact], ['电话', l.phone], ['邮箱', l.email], ['官网', l.website], ['地址', l.address], ['业务方向', l.business], ['来源', l.source], ['评分', l.score ? l.score + ' 分' : '待核实'], ['发现理由', l.reason], ['创建时间', formatLocalizedDateTime(l.createdAt)], ['更新时间', formatLocalizedDateTime(l.updated)]].map(([label, value]) => `<div class="detail-field"><label>${label}</label><strong>${escapeHTML(String(value || '未填写'))}</strong></div>`).join('')}</div>${sourceButton}`;
  openDrawer({ title: l.name, eyebrow: `线索 / ${l.id}`, body: `${tabBar}<div class="spread" style="margin-bottom:14px"><span class="badge ${l.converted ? 'green' : 'neutral'}">${l.converted ? '已转换' : '待跟进'}</span><div class="inline-actions"><button class="button" data-action="edit-lead" data-id="${escapeAttr(l.id)}">${icon('pencil')}编辑</button>${!l.converted ? `<button class="button primary" data-action="convert-lead" data-id="${escapeAttr(l.id)}">${icon('arrow-right')}转为客户</button>` : ''}<button class="button danger" data-action="delete-lead" data-id="${escapeAttr(l.id)}">${icon('trash-2')}删除</button></div></div>${content}` });
}

function leadCommunicationForm(leadID) {
  const lead=leads.find(item=>item.id===leadID);
  if(!lead)return;
  closeDrawer();
  const now=new Date(Date.now()-new Date().getTimezoneOffset()*60000).toISOString().slice(0,16);
  openModal({title:'新增跟进记录',eyebrow:`${lead.name} / 只能追加`,body:`<div class="form-grid">${selectField('跟进方式',['电话','邮件','微信','会议','拜访','短信','其它'],false,'leadCommType','电话')}${inputField('跟进时间',now,true,false,'datetime-local','leadCommOccurredAt')}${inputField('主题','',false,true,'text','leadCommSubject')}${inputField('联系人',lead.contact||'',false,true,'text','leadCommContact')}<div class="form-field full"><label>跟进内容 <span class="required">*</span></label><textarea class="textarea" id="leadCommContent" maxlength="10000" placeholder="记录线索反馈、结论和后续事项"></textarea><small>保存后不可修改或删除；转为客户时会一并复制。</small></div></div>`,footer:`<button class="button" data-action="cancel-lead-communication" data-id="${escapeAttr(leadID)}">取消</button><button class="button primary" data-action="save-lead-communication" data-id="${escapeAttr(leadID)}">${icon('plus')}追加记录</button>`});
}

async function saveLeadCommunication(leadID) {
  const content=formText('leadCommContent');
  const occurredAt=formText('leadCommOccurredAt');
  if(!content||!occurredAt){toast('保存失败','跟进时间和跟进内容为必填项。','warning');return;}
  const payload={type:formText('leadCommType'),subject:formText('leadCommSubject'),content,contact:formText('leadCommContact'),occurredAt};
  try {
    const record=await apiFetch(`/api/v1/leads/${encodeURIComponent(leadID)}/communications`,{method:'POST',body:JSON.stringify(payload)});
    state.leadCommunications[leadID]=[record,...(state.leadCommunications[leadID]||[])];
    closeModal();
    await leadDetail(leadID,'activity');
    toast('跟进记录已追加','该记录已永久保留，不能修改或删除。');
  } catch(error) { toast('跟进记录保存失败',error.message,'warning'); }
}

async function deleteLead(id) { if(!window.confirm('确定删除该线索吗？删除后将不再出现在线索列表中。'))return; try { await apiFetch(`/api/v1/leads/${encodeURIComponent(id)}`,{method:'DELETE'}); removeRecord(leads,id); closeDrawer(); renderPage(); toast('线索已删除','变更已写入本地数据库。'); } catch(error) { toast('删除失败',error.message,'warning'); } }

async function customerToLead(id) {
  const c = customers.find(x => x.id === id);
  if (!c) return;
  const choice = await confirmChoice({
    title: `将客户转化为线索`,
    question: `确定将客户 "${c.name}" 转化为线索吗？转化后将创建一条新线索。`,
    description: '选择"是"：保留当前客户并新增线索；选择"否"：转化后直接删除当前客户（关联业务记录会被删除）。',
    yesLabel: '是，保留客户',
    noLabel: '否，删除客户',
  });
  if (choice === null) return;
  const payload = {
    name: c.name,
    type: c.type,
    country: c.country,
    city: c.city,
    contact: c.contact,
    phone: c.phone,
    email: c.email,
    website: c.website,
    address: '',
    business: c.description,
    source: '客户转化线索',
    sourceUrl: '',
    score: 0,
    reason: `由客户 ${c.id} 反向转化`,
  };
  try {
    let communications = state.customerCommunications[id];
    if (!Array.isArray(communications)) {
      try {
        const result = await apiFetch(`/api/v1/accounts/${encodeURIComponent(id)}/communications`);
        communications = result.items || [];
        state.customerCommunications[id] = communications;
      } catch {
        communications = [];
      }
    }
    const lead = await apiFetch('/api/v1/leads', { method: 'POST', body: JSON.stringify(payload) });
    const copied = [];
    for (const item of communications) {
      try {
        const record = await apiFetch(`/api/v1/leads/${encodeURIComponent(lead.id)}/communications`, { method: 'POST', body: JSON.stringify({ type:item.type, subject:item.subject, content:item.content, contact:item.contact, occurredAt:item.occurredAt }) });
        copied.push(record);
      } catch (error) {
        toast('跟进记录复制失败', error.message, 'warning');
      }
    }
    if (copied.length) state.leadCommunications[lead.id] = copied;
    leads.push(lead);
    if (choice === false) {
      try {
        await apiFetch(`/api/v1/accounts/${encodeURIComponent(id)}`, { method: 'DELETE', body: JSON.stringify({ hardDelete: true }) });
      } catch (e) {
        toast('线索已创建，但客户删除失败', e.message, 'warning');
      }
      removeRecord(customers, id);
    }
    toast(choice === true ? '客户已转为线索并保留客户' : '客户已转为线索，客户已删除', `线索编号: ${lead.id}`);
    closeDrawer();
    renderPage();
  } catch (error) {
    toast('转化失败', error.message, 'warning');
  }
}

async function convertLead(id) {
  const lead = leads.find(l => l.id === id);
  if (!lead) return;
  if (lead.converted) { toast('无法转化', '该线索已转化为客户', 'warning'); return; }
  const choice = await confirmChoice({
    title: `将线索转化为客户`,
    question: `确定将线索 "${lead.name}" 转化为客户吗？转化后将创建一个新客户。`,
    description: '选择"是"：保留当前线索并标记为已转化；选择"否"：转化后直接删除当前线索。',
    yesLabel: '是，保留线索',
    noLabel: '否，删除线索',
  });
  if (choice === null) return;
  try {
    const response = await apiFetch(`/api/v1/leads/${encodeURIComponent(id)}/convert`, { method: 'POST', body: JSON.stringify({ keepSource: choice === true }) });
    const customer = response.customer;
    if (choice === true) {
      lead.converted = true;
      lead.convertedAt = customer.createdAt;
      lead.convertedId = customer.id;
    } else {
      removeRecord(leads, id);
    }
    customers.push(customer);
    closeDrawer();
    renderPage();
    toast(choice === true ? '线索已转化为客户并保留线索' : '线索已转化为客户，线索已删除', `客户编号: ${customer.id}`);
  } catch (error) {
    toast('转化失败', error.message, 'warning');
  }
}
async function deleteQuote(id) { if (!window.confirm('确定归档这份报价单吗？')) return; try { await apiFetch(`/api/v1/quotes/${encodeURIComponent(id)}`,{method:'DELETE'}); removeRecord(quotes,id); closeDrawer(); renderPage(); toast('报价单已归档','变更已写入本地数据库。'); } catch(error) { toast('归档失败',error.message,'warning'); } }
async function deleteOrder(id) { if (!window.confirm('确定归档这份订单吗？')) return; try { await apiFetch(`/api/v1/orders/${encodeURIComponent(id)}`,{method:'DELETE'}); removeRecord(orders,id); await loadBusinessData(true); closeDrawer(); renderPage(); toast('订单已归档','变更已写入本地数据库。'); } catch(error) { toast('归档失败',error.message,'warning'); } }
async function deleteDocument(id) { if (!window.confirm('确定归档这份单据吗？')) return; try { await apiFetch(`/api/v1/documents/${encodeURIComponent(id)}`,{method:'DELETE'}); removeRecord(documents,id); closeDrawer(); renderPage(); toast('单据已归档','变更已写入本地数据库。'); } catch(error) { toast('归档失败',error.message,'warning'); } }
async function downloadQuote(id) {
  window.location.assign(`/api/v1/quotes/${encodeURIComponent(id)}/download`);
}
async function downloadOrder(id) {
  window.location.assign(`/api/v1/orders/${encodeURIComponent(id)}/download`);
}
function documentDownloadFormats(documentType) {
  if (documentType === 'PI') return [{ value: 'pdf', label: 'PDF' }];
  if (documentType === '报关单') return [{ value: 'pdf', label: 'PDF' }, { value: 'xml', label: 'XML' }];
  return [{ value: 'pdf', label: 'PDF' }, { value: 'word', label: 'Word' }, { value: 'excel', label: 'Excel（保留标准模板）' }];
}
function downloadDocument(id, format='') {
  const document = documents.find(item => item.id === id);
  if (!document) return;
  if (!format) {
    const options = documentDownloadFormats(document.type);
    if (options.length === 1) {
      window.location.assign(`/api/v1/documents/${encodeURIComponent(id)}/download?format=${encodeURIComponent(options[0].value)}`);
      return;
    }
    openModal({
      title: `下载 ${document.type}`,
      eyebrow: `${document.id} / 选择输出格式`,
      body: `<div class="form-section"><h3>选择文件格式</h3><p>系统会先按当前订单、客户和产品快照填充字段，再按所选格式导出。PI 只支持 PDF；CI、PL、合同支持 PDF、Word、Excel；报关单支持 PDF 和 XML。</p></div><div class="filter-row document-download-formats">${options.map(option => `<button class="button ${option.value === 'pdf' ? 'primary' : ''}" data-action="download-document-format" data-id="${escapeAttr(id)}" data-format="${escapeAttr(option.value)}">${icon(option.value === 'pdf' ? 'file-text' : option.value === 'xml' ? 'file-code-2' : option.value === 'excel' ? 'file-spreadsheet' : 'file-type-2')}${escapeHTML(option.label)}</button>`).join('')}</div>`,
      footer: `<button class="button" data-action="close-modal">取消</button>`
    });
    return;
  }
  window.location.assign(`/api/v1/documents/${encodeURIComponent(id)}/download?format=${encodeURIComponent(format)}`);
}

function openNotifications() {
  const pendingFiles=files.filter(file=>file.status!=='Indexed');
  const shippedOrders=orders.filter(order=>order.status==='Shipped');
  const openClawOK=Boolean(state.systemHealth?.openclaw?.ok);
  const entries=[];
  if(pendingFiles.length) entries.push([`${pendingFiles.length} 份文件等待解析或复核`,'数据库 · 当前状态']);
  if(shippedOrders.length) entries.push([`${shippedOrders.length} 个订单处于已发运状态`,'订单 · 当前状态']);
  entries.push([openClawOK?'OpenClaw Gateway 当前可用':'OpenClaw Gateway 状态待检查','设置 · 实时健康状态']);
  openDrawer({title:'通知',eyebrow:'当前系统状态',body:`<div class="timeline">${entries.map(([title,detail])=>`<div class="timeline-item"><h4>${escapeHTML(title)}</h4><p>${escapeHTML(detail)}</p></div>`).join('')}</div>`});
}

async function convertQuoteToOrder(id) {
  try { const record=await apiFetch(`/api/v1/quotes/${encodeURIComponent(id)}/convert-order`,{method:'POST',body:'{}'}); upsertRecord(orders,record); await loadBusinessData(true); closeDrawer(); setPage('orders'); toast('订单已创建',`${record.id} 已保留报价来源和产品快照。`); }
  catch(error) { toast('转换失败',error.message,'warning'); }
}

async function loadTemplates(kind=state.templateKind, force=false) {
  if (state.templatesLoading && !force) return;
  state.templatesLoading = true;
  state.templatesError = '';
  try {
    const data = await apiFetch(`/api/v1/templates?kind=${encodeURIComponent(kind)}`);
    state.templates = Array.isArray(data.items) ? data.items : [];
  } catch (error) {
    state.templatesError = error.message || text('模板读取失败', 'Failed to load templates');
    if (!state.refreshActions.has('refresh-templates')) toast(text('模板读取失败', 'Failed to load templates'), error.message, 'warning');
    state.templates = [];
  } finally {
    state.templatesLoading = false;
  }
}

async function templateCenter(kind) {
  const name={quote:'报价单',order:'订单',document:'单据'}[kind]||'业务';
  state.templateKind=kind;
  state.templatePage = 1;
  if (kind === 'order') {
    orderTemplateExplanationCenter();
    return;
  }
  await loadTemplates(kind,true);
  if (kind === 'quote') {
    quoteTemplateConfigCenter();
    return;
  }
  if (kind === 'document') {
    documentTemplateConfigCenter();
    return;
  }
  const rows=sortRows(state.templates.filter(item=>item.kind===kind), state.templateSort, { updated: item => timestampValue(item.updated), name: item => String(item.name || '') });
  const pageSizeOptions = [10,20,50,100];
  const pageSize = pageSizeOptions.includes(Number(state.templatePageSize)) ? Number(state.templatePageSize) : 10;
  const totalPages = Math.max(1, Math.ceil(rows.length / pageSize));
  if (state.templatePage > totalPages) state.templatePage = totalPages;
  const start = (state.templatePage - 1) * pageSize;
  const pageRows = rows.slice(start, start + pageSize);
  const selected=state.templateUploads.filter(item=>item.kind===kind).slice(-1)[0];
  const uploadControls = kind === 'document' ? '' : `<input id="templateImageInput" type="file" accept="image/jpeg,image/png,image/webp" hidden><input id="templateFileInput" type="file" accept=".docx,.xlsx,.pdf,.html,.htm,.txt,.md" hidden><button class="button" data-action="upload-template-image">${icon('image-up')}上传图片生成模板</button><button class="button primary" data-action="upload-template-file">${icon('file-up')}上传模板</button>`;
  const uploadStatus = kind === 'document' ? '' : selected ? `<section class="template-upload-status"><span class="setting-icon">${icon(selected.mode==='image'?'scan-line':'file-check-2')}</span><div><strong>${escapeHTML(selected.name)}</strong><span>${escapeHTML(selected.size)} · ${selected.mode==='image'?'图片模板':'文件模板'} · ${escapeHTML(selected.status||'处理中')}</span><small>${escapeHTML(selected.message||'正在同步到后端模板库。')}</small></div>${badge(selected.status==='已上传'?'Active':'Review')}</section>` : '';
  openModal({title:`${name}模板管理`,eyebrow:'模板中心 / 实时接口',wide:true,body:`${kind === 'document' ? '' : '<input id="templateImageInput" type="file" accept="image/jpeg,image/png,image/webp" hidden><input id="templateFileInput" type="file" accept=".docx,.xlsx,.pdf,.html,.htm,.txt,.md" hidden>'}<div class="toolbar" style="margin-bottom:14px"><span class="badge ${rows.length?'green':'neutral'}">${rows.length ? `${rows.length} 个模板` : '暂无模板'}</span><span class="spacer"></span><select class="select" id="templatePageSize">${pageSizeOptions.map(size=>`<option value="${size}" ${size===pageSize?'selected':''}>每页 ${size} 条</option>`).join('')}</select>${refreshButton('refresh-templates',text('刷新','Refresh'))}${uploadControls}</div>${uploadStatus}<div class="data-wrap"><table class="data-table" style="min-width:820px"><thead><tr><th>模板名称</th><th>来源</th><th>版本</th><th>文件</th><th>状态</th><th>${sortHeader('更新时间','template','updated',state.templateSort)}</th><th>操作</th></tr></thead><tbody>${pageRows.map(t=>templateRow(t)).join('') || `<tr><td colspan="7"><div class="empty-state">${icon('layout-template')}<div><h3>暂无${escapeHTML(name)}模板</h3><p>只保留默认值和字段映射，生成时按单据类型导出。</p></div></div></td></tr>`}</tbody></table></div><div class="pagination"><span>共 ${rows.length} 条记录 · 第 ${state.templatePage} / ${totalPages} 页</span><div class="inline-actions"><button class="button small ghost" data-action="template-page-prev" ${state.templatePage<=1?'disabled':''}>${icon('chevron-left')}</button><button class="button small" data-action="template-page-current">${state.templatePage}</button><button class="button small ghost" data-action="template-page-next" ${state.templatePage>=totalPages?'disabled':''}>${icon('chevron-right')}</button></div></div><div class="model-warning" style="margin-top:14px"><span>${icon('info')} 只维护默认值和字段映射，出单时按订单生成。</span></div><ol class="template-flow"><li>识别模板 → 读取默认值</li><li>按订单、客户、产品实时填充</li><li>按所选格式下载</li></ol>`,footer:`<button class="button" data-action="close-modal">关闭</button>`});
  if (kind !== 'document') {
    document.getElementById('templateImageInput')?.addEventListener('change',event=>handleTemplateFile(event.target.files?.[0],'image',kind));
    document.getElementById('templateFileInput')?.addEventListener('change',event=>handleTemplateFile(event.target.files?.[0],'file',kind));
  }
  document.getElementById('templatePageSize')?.addEventListener('change',e=>{state.templatePageSize=Number(e.target.value)||10;state.templatePage=1;void templateCenter(kind);});
}

function orderTemplateExplanationCenter() {
  openModal({
    title:'订单说明',
    eyebrow:'订单 / 单据关系',
    wide:true,
    body:`<div class="standard-template-layout">
      <section class="standard-template-summary">
        <span class="setting-icon">${icon('package-check')}</span>
        <div>
          <h3>订单不单独维护模板</h3>
          <p>订单只保存业务数据；需要出具 PI、CI、PL、合同、报关单时，到单据模块按订单生成。</p>
          <div class="mini-meta"><span>订单：业务数据源</span><span>单据：按订单生成文件</span><span>PI：属于单据类型</span></div>
        </div>
        ${badge('已确认')}
      </section>
      <div class="data-wrap"><table class="data-table" style="min-width:760px"><thead><tr><th>业务对象</th><th>职责</th><th>模板状态</th></tr></thead><tbody>
        <tr><td><strong>报价单</strong></td><td>维护报价明细，下载标准报价 PDF</td><td>${badge('已内置')}</td></tr>
        <tr><td><strong>订单</strong></td><td>维护订单数据和流程，不直接出模板文件</td><td>${badge('不需要')}</td></tr>
        <tr><td><strong>单据</strong></td><td>关联订单生成 PI、CI、PL、合同、报关单</td><td>${badge('已内置')}</td></tr>
      </tbody></table></div>
      <div class="model-warning"><span>${icon('info')} 订单只保留业务数据，单据从订单生成文件。</span></div>
    </div>`,
    footer:`<button class="button" data-action="close-modal">关闭</button><button class="button primary" data-page="documents">${icon('file-check-2')}去生成单据</button>`
  });
}

function documentTemplateConfigCenter() {
  const rows=state.templates.filter(item=>item.kind==='document'&&!String(item.status||'').toLowerCase().includes('archived'));
  const pi=rows.find(item=>item.id==='DOCUMENT-TPL-PI-20260625') || rows.find(item=>String(item.fileName||'').toLowerCase().endsWith('.pdf')) || {};
  const customs=rows.find(item=>item.id==='DOCUMENT-TPL-CUSTOMS-20260826') || {};
  const contract=rows.find(item=>item.id==='DOCUMENT-TPL-CONTRACT-20260826') || {};
  const invoice=rows.find(item=>item.id==='DOCUMENT-TPL-INVOICE-20260826') || {};
  const packing=rows.find(item=>item.id==='DOCUMENT-TPL-PACKING-20260826') || {};
  const tpl=pi.id ? pi : (invoice.id || packing.id || customs.id || contract.id ? (invoice.id ? invoice : packing.id ? packing : customs.id ? customs : contract) : {});
  const defaults=documentTemplateDefaultValuesJS(tpl.defaultValues);
  state.formContext={type:'template',id:tpl.id||'',documentTemplateIds:{pi:pi.id||'',customs:customs.id||'',contract:contract.id||'',invoice:invoice.id||'',packing:packing.id||''}};
  const body=`<div class="standard-template-layout">
    <section class="standard-template-summary">
      <span class="setting-icon">${icon('file-check-2')}</span>
      <div>
        <h3>单据标准模板</h3>
        <p>维护默认值；生成单据时按订单自动填充并下载。</p>
        <div class="mini-meta"><span>PI：${escapeHTML(pi.fileName||'未识别')}</span><span>CI：${escapeHTML(invoice.fileName||'未识别')}</span><span>PL：${escapeHTML(packing.fileName||'未识别')}</span><span>合同：${escapeHTML(contract.fileName||'未识别')}</span><span>报关单：${escapeHTML(customs.fileName||'未识别')}</span></div>
      </div>
      ${badge('默认')}
    </section>
    <div class="data-wrap"><table class="data-table" style="min-width:980px"><thead><tr><th>模板</th><th>用途</th><th>支持格式</th><th>状态</th><th>操作</th></tr></thead><tbody>
      ${pi.id?`<tr><td><strong>${escapeHTML(pi.name)}</strong></td><td>生成 PI 单</td><td>PDF</td><td>${badge(pi.status||'Active')}</td><td><button class="button small" data-action="template-preview" data-id="${escapeAttr(pi.id)}">${icon('eye')}预览</button></td></tr>`:''}
      ${invoice.id?`<tr><td><strong>${escapeHTML(invoice.name)}</strong></td><td>生成 CI / 发票</td><td>PDF / Word / Excel</td><td>${badge(invoice.status||'Active')}</td><td><button class="button small" data-action="template-preview" data-id="${escapeAttr(invoice.id)}">${icon('eye')}预览</button></td></tr>`:''}
      ${packing.id?`<tr><td><strong>${escapeHTML(packing.name)}</strong></td><td>生成 PL / 装箱单</td><td>PDF / Word / Excel</td><td>${badge(packing.status||'Active')}</td><td><button class="button small" data-action="template-preview" data-id="${escapeAttr(packing.id)}">${icon('eye')}预览</button></td></tr>`:''}
      ${contract.id?`<tr><td><strong>${escapeHTML(contract.name)}</strong></td><td>生成合同</td><td>PDF / Word / Excel</td><td>${badge(contract.status||'Active')}</td><td><button class="button small" data-action="template-preview" data-id="${escapeAttr(contract.id)}">${icon('eye')}预览</button></td></tr>`:''}
      ${customs.id?`<tr><td><strong>${escapeHTML(customs.name)}</strong></td><td>生成报关单</td><td>PDF / XML</td><td>${badge(customs.status||'Active')}</td><td><button class="button small" data-action="template-preview" data-id="${escapeAttr(customs.id)}">${icon('eye')}预览</button></td></tr>`:''}
    </tbody></table></div>
    <div class="form-grid">
      <div class="form-section full"><h3>供方默认信息</h3><p>客户、订单、产品明细由业务数据实时填充；供方和贸易默认值在这里统一维护。</p></div>
      ${inputField('供方公司',defaults['supplier.company'],false,false,'text','documentDefaultSupplierCompany')}
      ${inputField('供方地址',defaults['supplier.address'],false,false,'text','documentDefaultSupplierAddress')}
      ${inputField('供方国家',defaults['supplier.country'],false,false,'text','documentDefaultSupplierCountry')}
      ${inputField('供方电话',defaults['supplier.phone'],false,false,'text','documentDefaultSupplierPhone')}
      ${inputField('供方邮箱',defaults['supplier.email'],false,false,'email','documentDefaultSupplierEmail')}
      ${inputField('供方网址',defaults['supplier.website'],false,false,'text','documentDefaultSupplierWebsite')}
      <div class="form-section full"><h3>报关与贸易默认值</h3><p>用于合同、发票、装箱单和报关单的字段填充。</p></div>
      ${inputField('境内发货人',defaults['domestic.shipper'],false,false,'text','documentDefaultDomesticShipper')}
      ${inputField('境内发货人地址',defaults['domestic.shipper.address'],false,false,'text','documentDefaultDomesticShipperAddress')}
      ${inputField('海关编码',defaults['customs.code'],false,false,'text','documentDefaultCustomsCode')}
      ${inputField('出口海关',defaults['exit.customs'],false,false,'text','documentDefaultExitCustoms')}
      ${inputField('贸易方式',defaults['trade.mode'],false,false,'text','documentDefaultTradeMode')}
      ${inputField('贸易条款',defaults['trade.term'],false,false,'text','documentDefaultTradeTerm')}
      ${inputField('运输方式',defaults['transport.mode'],false,false,'text','documentDefaultTransportMode')}
      ${inputField('结算方式',defaults['settlement.method'],false,false,'text','documentDefaultSettlementMethod')}
      ${inputField('起运港',defaults['port.departure'],false,false,'text','documentDefaultPortDeparture')}
      ${inputField('成交地',defaults['contract.sign.place'],false,false,'text','documentDefaultSignPlace')}
      ${inputField('原产国',defaults['origin.country'],false,false,'text','documentDefaultOriginCountry')}
      ${inputField('包装类型',defaults['packaging.type'],false,false,'text','documentDefaultPackagingType')}
      ${inputField('默认箱数',defaults['package.count'],false,false,'number','documentDefaultPackageCount')}
      ${inputField('默认单位',defaults['quantity.unit'],false,false,'text','documentDefaultQuantityUnit')}
      ${inputField('毛重',defaults['gross.weight'],false,false,'text','documentDefaultGrossWeight')}
      ${inputField('净重',defaults['net.weight'],false,false,'text','documentDefaultNetWeight')}
      <div class="form-section full"><h3>PI 与备注默认值</h3></div>
      ${inputField('付款条款',defaults['payment.terms'],false,false,'text','documentDefaultPaymentTerms')}
      <div class="form-field full"><label>单据备注</label><textarea class="textarea" id="documentDefaultNotes" rows="3">${escapeHTML(defaults['document.notes'])}</textarea></div>
      <div class="form-field full"><label>银行账户</label><textarea class="textarea" id="documentDefaultBankAccount" rows="3">${escapeHTML(defaults['bank.account'])}</textarea></div>
      <div class="form-field full"><label>申报要素默认提示</label><textarea class="textarea" id="documentDefaultDeclarationElement" rows="3">${escapeHTML(defaults['declaration.element'])}</textarea></div>
    </div>
    <div class="model-warning" style="margin-top:14px"><span>${icon('info')} 生成时自动填充订单、客户和产品信息。</span></div>
  </div>`;
  openModal({title:'标准单据模板配置',eyebrow:'系统内置模板 / 默认值',wide:true,body,footer:`<button class="button" data-action="template-preview" data-id="${escapeAttr(pi.id||invoice.id||packing.id||contract.id||customs.id||'')}">${icon('eye')}预览模板</button><button class="button primary" data-action="save-template">${icon('save')}保存默认值</button>`});
}

function quoteTemplateConfigCenter() {
  const rows=state.templates.filter(item=>item.kind==='quote'&&!String(item.status||'').toLowerCase().includes('archived'));
  const tpl=rows.find(item=>item.default) || rows[0] || {};
  const defaults=quoteTemplateDefaultValuesJS(tpl.defaultValues);
  const body=`<div class="standard-template-layout">
    <section class="standard-template-summary">
      <span class="setting-icon">${icon('file-check-2')}</span>
      <div>
        <h3>${escapeHTML(tpl.name||'STRATRONIX 标准报价单 PDF 模板')}</h3>
        <p>报价单固定使用系统内置 PDF 标准模板，不再支持上传图片、上传模板或任意 PDF 自动识别。这里只维护生成时会复用的默认填充值。</p>
        <div class="mini-meta"><span>版本：${escapeHTML(tpl.version||'2026-08-19')}</span><span>状态：${escapeHTML(tpl.status||'Active')}</span><span>更新时间：${escapeHTML(tpl.updated||'')}</span></div>
      </div>
      ${badge('默认')}
    </section>
    <div class="form-grid">
      <div class="form-section full"><h3>供方默认信息</h3><p>用于填充 PDF 右侧供方区域；客户方和报价明细仍从客户、报价单、产品实时读取。</p></div>
      ${inputField('供方公司',defaults['supplier.company'],false,false,'text','templateDefaultSupplierCompany')}
      ${inputField('供方联系人',defaults['supplier.contact'],false,false,'text','templateDefaultSupplierContact')}
      ${inputField('供方电话',defaults['supplier.phone'],false,false,'text','templateDefaultSupplierPhone')}
      ${inputField('供方邮箱',defaults['supplier.email'],false,false,'email','templateDefaultSupplierEmail')}
      ${inputField('供方网址',defaults['supplier.website'],false,false,'text','templateDefaultSupplierWebsite')}
      <div></div>
      <div class="form-section full"><h3>报价条款默认值</h3><p>新建报价单会自动带入；生成 PDF 时报价单字段优先，没填写才使用这里的默认值。</p></div>
      ${inputField('默认价格条件',defaults['quote.priceTerms'],false,false,'text','templateDefaultPriceTerms')}
      ${inputField('默认付款条件',defaults['quote.paymentTerms'],false,false,'text','templateDefaultPaymentTerms')}
      ${inputField('默认目的港/目的地',defaults['quote.destination'],false,false,'text','templateDefaultDestination')}
      ${inputField('默认交期',defaults['quote.leadTime'],false,false,'text','templateDefaultLeadTime')}
      ${inputField('默认质保',defaults['quote.warranty'],false,false,'text','templateDefaultWarranty')}
      ${inputField('默认认证',defaults['quote.certification'],false,false,'text','templateDefaultCertification')}
      ${inputField('默认包装',defaults['quote.packaging'],false,false,'text','templateDefaultPackaging')}
      ${inputField('默认有效期天数',defaults['quote.validityDays'],false,false,'number','templateDefaultValidityDays')}
      <div class="form-field full"><label>默认备注</label><textarea class="textarea" id="templateDefaultNote" rows="3">${escapeHTML(defaults['quote.note'])}</textarea></div>
    </div>
    <div class="model-warning" style="margin-top:14px"><span>${icon('info')} 版式、字段坐标和模板文件由系统维护；用户只需要维护这些通用默认值。实时字段包括报价单号、日期、客户、产品、数量、单价、运费和总计。</span></div>
  </div>`;
  state.formContext={type:'template',id:tpl.id||''};
  openModal({title:'标准报价单配置',eyebrow:'系统内置模板 / 默认值',wide:true,body,footer:`<button class="button" data-action="template-preview" data-id="${escapeAttr(tpl.id||'')}">${icon('eye')}预览模板</button><button class="button primary" data-action="save-template">${icon('save')}保存默认值</button>`});
}

function quoteTemplateDefaultValuesJS(values={}) {
  const defaults={
    'supplier.company':'STRATRONIX / 鼎图',
    'supplier.contact':'Donald',
    'supplier.phone':'86-755-23086689',
    'supplier.email':'info@stratronix.ai',
    'supplier.website':'www.stratronix.ai',
    'quote.priceTerms':'FOB Shenzhen',
    'quote.paymentTerms':'T/T 30% deposit, 70% before shipment',
    'quote.shipping':'Shipping to be confirmed',
    'quote.destination':'Rotterdam',
    'quote.leadTime':'15-20 working days after deposit received',
    'quote.warranty':'12 months under STRATRONIX standard terms',
    'quote.certification':'CE / FCC / RoHS if applicable',
    'quote.packaging':'Standard export carton',
    'quote.note':'Quotation is subject to final quantity and specification confirmation.',
    'quote.validityDays':'30',
  };
  return {...defaults,...(values||{})};
}

function documentTemplateDefaultValuesJS(values={}) {
  const defaults={
    'supplier.company':'Stratronix Technology (Shenzhen) Company, Limited',
    'supplier.address':'Shenzhen China 528201',
    'supplier.country':'China',
    'supplier.phone':'86-755-23086689',
    'supplier.email':'info@stratronix.ai',
    'supplier.website':'www.stratronix.ai',
    'domestic.shipper':'Stratronix Technology (Shenzhen) Company, Limited',
    'domestic.shipper.address':'Shenzhen China 528201',
    'customs.code':'',
    'exit.customs':'皇岗海关',
    'trade.mode':'一般贸易',
    'trade.term':'FOB',
    'transport.mode':'航空',
    'settlement.method':'T/T',
    'port.departure':'Shenzhen',
    'contract.sign.place':'Shenzhen',
    'origin.country':'中国',
    'packaging.type':'纸箱',
    'package.count':'1',
    'quantity.unit':'台',
    'gross.weight':'',
    'net.weight':'',
    'payment.terms':'Due on Receipt',
    'document.notes':'1. STA-100, HDMI CABLE, MANUAL, GIFTBOX in total one box;\n2. Product details and customs declaration elements require final manual review.',
    'bank.account':'BANK ACCOUNT:',
    'declaration.element':'品牌类型、出口享惠情况、用途、材质、规格型号等申报要素待人工复核。',
  };
  return {...defaults,...(values||{})};
}

function templateRow(t={}) {
  const actions=[
    `<button class="button small" data-action="template-preview" data-id="${escapeAttr(t.id)}">${icon('eye')}预览</button>`,
    `<button class="button small" data-action="template-edit" data-id="${escapeAttr(t.id)}">${icon('pencil')}编辑</button>`,
    t.default ? `<span class="badge green">默认</span>` : `<button class="button small" data-action="template-default" data-id="${escapeAttr(t.id)}">${icon('badge-check')}设为默认</button>`,
    t.default ? '' : `<button class="button danger small" data-action="template-delete" data-id="${escapeAttr(t.id)}">${icon('trash-2')}删除</button>`,
  ].filter(Boolean).join('');
  return `<tr><td><strong>${escapeHTML(t.name)}</strong>${t.default?`<small class="secondary-text"> 当前默认模板</small>`:''}</td><td>${escapeHTML(t.source||'上传')}</td><td>${escapeHTML(t.version||'v1')}</td><td>${escapeHTML(t.fileName||'系统模板')}<br><small class="secondary-text">${escapeHTML(t.size||'')}</small></td><td>${badge(t.status||'Draft')}</td><td>${escapeHTML(t.updated||'')}</td><td><span class="table-actions">${actions}</span></td></tr>`;
}

async function handleTemplateFile(file,mode,kind) {
  if(!file)return;
  const allowed=mode==='image'?/\.(jpe?g|png|webp)$/i:/\.(docx|xlsx|pdf|html?|txt|md)$/i;
  if(!allowed.test(file.name)){toast('文件格式不支持',mode==='image'?'请选择 JPG、PNG 或 WebP 图片。':'请选择 DOCX、XLSX、PDF 或 HTML 模板。','warning');return;}
  if(file.size>20*1024*1024){toast('文件过大','模板文件不能超过 20 MB。','warning');return;}
  const size=file.size>=1024*1024?`${(file.size/1024/1024).toFixed(1)} MB`:`${Math.max(1,Math.round(file.size/1024))} KB`;
  state.templateUploads.push({kind,mode,name:file.name,size,status:'上传中',message:'正在上传并写入模板库。'});
  void templateCenter(kind);
  const form=new FormData();form.append('file',file);form.append('kind',kind);
  try {
    const record=await apiFetch(mode==='image'?'/api/v1/templates/image-recognition':'/api/v1/templates/upload',{method:'POST',body:form});
    state.templateUploads.push({kind,mode,name:file.name,size,status:'已上传',message:`${record.name} 已保存，可编辑字段映射或发布为默认。`});
    toast('模板已上传',`${record.name} 已写入模板库。`);
  }
  catch(error){state.templateUploads.push({kind,mode,name:file.name,size,status:'上传失败',message:error.message});toast('模板上传失败',error.message,'warning');}
  await templateCenter(kind);
}

function editTemplateForm(id) {
  const t=state.templates.find(item=>item.id===id);
  if(!t){toast('模板不存在','请刷新模板列表后重试。','warning');return;}
  if (t.kind === 'quote') {
    state.formContext={type:'template',id:t.id};
    quoteTemplateConfigCenter();
    return;
  }
  state.formContext={type:'template',id:t.id};
  const pdfFields = JSON.stringify(t.pdfFields||defaultPdfFieldsForTemplate(t.kind),null,2);
  const pdfFormFields = JSON.stringify(t.pdfFormFields||[],null,2);
  openModal({title:'编辑模板',eyebrow:`${templateKindLabelJS(t.kind)} / ${t.id}`,body:`<div class="form-grid">${inputField('模板名称',t.name||'',true,false,'text','templateName')}${inputField('版本号',t.version||'v1',true,false,'text','templateVersion')}${selectField('状态',[{value:'Draft',label:'草稿 Draft'},{value:'Review',label:'待复核 Review'},{value:'Active',label:'启用 Active'}],false,'templateStatus',t.status||'Draft')}${selectField('输出格式',[{value:'html',label:'HTML 文件'},{value:'pdf',label:'PDF 文件'}],false,'templateOutputFormat',t.outputFormat||'html')}<div class="form-section full"><h3>已识别字段</h3><p>${(t.placeholders||[]).map(v=>`<code>${escapeHTML(v)}</code>`).join(' ') || '未识别到占位符，将使用系统默认字段。'}</p></div><div class="form-section full"><h3>字段映射</h3><textarea id="templateFieldMapping" rows="8">${escapeHTML(JSON.stringify(t.fieldMapping||{},null,2))}</textarea><small class="secondary-text">JSON 左侧写模板字段名，右侧写业务字段路径，例如 <code>"customer.name"</code>。</small></div><div class="form-section full"><h3>PDF 字段坐标</h3><textarea id="templatePdfFields" rows="10">${escapeHTML(pdfFields)}</textarea><small class="secondary-text">x/y 以 PDF 左下角为原点，单位 points。Page 默认 1。若模板本身带表单字段，也可在下方填写 PDF 表单字段名列表。</small></div><div class="form-section full"><h3>PDF 表单字段名</h3><textarea id="templatePdfFormFields" rows="4">${escapeHTML(pdfFormFields)}</textarea><small class="secondary-text">仅当模板是 AcroForm PDF 时生效。留空则使用坐标叠加。</small></div><div class="model-warning full"><span>${icon('info')} 字段映射按 JSON 保存。业务生成时会把对应字段写入模板占位符，PDF 模板会优先按表单字段填充，再回退到坐标叠加。</span></div></div>`,footer:formFooter('保存模板','save-template')});
}

async function saveTemplate() {
  const id=state.formContext?.id;
  const current=state.templates.find(item=>item.id===id);
  if(!current)return;
  if (current.kind === 'quote' || current.kind === 'document') {
    const defaultValues=current.kind==='quote'?{
        'supplier.company':formText('templateDefaultSupplierCompany'),
        'supplier.contact':formText('templateDefaultSupplierContact'),
        'supplier.phone':formText('templateDefaultSupplierPhone'),
        'supplier.email':formText('templateDefaultSupplierEmail'),
        'supplier.website':formText('templateDefaultSupplierWebsite'),
        'quote.priceTerms':formText('templateDefaultPriceTerms'),
        'quote.paymentTerms':formText('templateDefaultPaymentTerms'),
        'quote.destination':formText('templateDefaultDestination'),
        'quote.leadTime':formText('templateDefaultLeadTime'),
        'quote.warranty':formText('templateDefaultWarranty'),
        'quote.certification':formText('templateDefaultCertification'),
        'quote.packaging':formText('templateDefaultPackaging'),
        'quote.note':formText('templateDefaultNote'),
        'quote.validityDays':formText('templateDefaultValidityDays') || '30',
      }:{
        'supplier.company':formText('documentDefaultSupplierCompany'),
        'supplier.address':formText('documentDefaultSupplierAddress'),
        'supplier.country':formText('documentDefaultSupplierCountry'),
        'supplier.phone':formText('documentDefaultSupplierPhone'),
        'supplier.email':formText('documentDefaultSupplierEmail'),
        'supplier.website':formText('documentDefaultSupplierWebsite'),
        'domestic.shipper':formText('documentDefaultDomesticShipper'),
        'domestic.shipper.address':formText('documentDefaultDomesticShipperAddress'),
        'customs.code':formText('documentDefaultCustomsCode'),
        'exit.customs':formText('documentDefaultExitCustoms'),
        'trade.mode':formText('documentDefaultTradeMode'),
        'trade.term':formText('documentDefaultTradeTerm'),
        'transport.mode':formText('documentDefaultTransportMode'),
        'settlement.method':formText('documentDefaultSettlementMethod'),
        'port.departure':formText('documentDefaultPortDeparture'),
        'contract.sign.place':formText('documentDefaultSignPlace'),
        'origin.country':formText('documentDefaultOriginCountry'),
        'packaging.type':formText('documentDefaultPackagingType'),
        'package.count':formText('documentDefaultPackageCount') || '1',
        'quantity.unit':formText('documentDefaultQuantityUnit') || '台',
        'gross.weight':formText('documentDefaultGrossWeight'),
        'net.weight':formText('documentDefaultNetWeight'),
        'payment.terms':formText('documentDefaultPaymentTerms'),
        'document.notes':formText('documentDefaultNotes'),
        'bank.account':formText('documentDefaultBankAccount'),
        'declaration.element':formText('documentDefaultDeclarationElement'),
      };
    const targets=current.kind==='document'
      ? state.templates.filter(item=>item.kind==='document'&&!String(item.status||'').toLowerCase().includes('archived'))
      : [current];
    try {
      for (const target of targets) {
        await apiFetch(`/api/v1/templates/${encodeURIComponent(target.id)}`,{method:'PATCH',body:JSON.stringify({...target,defaultValues})});
      }
      await loadTemplates(current.kind,true);
      closeModal();
      toast('默认值已保存',current.kind==='quote'?'后续生成报价单会使用新的标准模板默认值。':'后续生成单据会使用新的标准模板默认值。');
    } catch(error) {toast('默认值保存失败',error.message,'warning');}
    return;
  }
  let mapping=current.fieldMapping||{};
  let pdfFields=current.pdfFields||[];
  let pdfFormFields=current.pdfFormFields||[];
  try {mapping=JSON.parse(document.getElementById('templateFieldMapping')?.value||'{}');}
  catch {toast('保存失败','字段映射必须是合法 JSON。','warning');return;}
  try {pdfFields=JSON.parse(document.getElementById('templatePdfFields')?.value||'[]');}
  catch {toast('保存失败','PDF 字段坐标必须是合法 JSON。','warning');return;}
  try {pdfFormFields=JSON.parse(document.getElementById('templatePdfFormFields')?.value||'[]');}
  catch {toast('保存失败','PDF 表单字段名必须是合法 JSON。','warning');return;}
  const payload={...current,name:formText('templateName'),version:formText('templateVersion'),status:formText('templateStatus'),outputFormat:formText('templateOutputFormat'),fieldMapping:mapping,pdfFields:pdfFields,pdfFormFields:pdfFormFields};
  try {
    await apiFetch(`/api/v1/templates/${encodeURIComponent(id)}`,{method:'PATCH',body:JSON.stringify(payload)});
    closeModal();
    await templateCenter(current.kind);
    toast('模板已保存',`${payload.name} 已更新。`);
  } catch(error) {toast('模板保存失败',error.message,'warning');}
}

async function templateAction(action,id='') {
  const templateID=id||state.templates[0]?.id;
  if(!templateID){toast('请选择模板','当前没有可操作模板。','warning');return;}
  try {
    if(action==='default'){
      const record=await apiFetch(`/api/v1/templates/${encodeURIComponent(templateID)}/publish`,{method:'POST',body:'{}'});
      toast('默认模板已更新',`${record.name} 已设为默认。`);
      await templateCenter(record.kind);
    } else if(action==='preview') {
      window.location.assign(`/api/v1/templates/${encodeURIComponent(templateID)}/render`);
    } else if(action==='edit') {
      editTemplateForm(templateID);
    } else if(action==='delete') {
      await apiFetch(`/api/v1/templates/${encodeURIComponent(templateID)}`,{method:'DELETE'});
      toast('模板已删除','模板已从列表归档。');
      await templateCenter(state.templateKind);
    }
  }
  catch(error){toast('模板操作失败',error.message,'warning');}
}

function templateKindLabelJS(kind) {
  return {quote:'报价单',order:'订单',document:'单据'}[kind]||'业务';
}

function defaultPdfFieldsForTemplate(kind) {
  const common = [
    { key: 'company.name', label: '公司名称', page: 1, x: 42, y: 800, fontSize: 12, align: 'l' },
    { key: 'customer.name', label: '客户名称', page: 1, x: 42, y: 772, fontSize: 11, align: 'l' },
    { key: 'record.id', label: '单号', page: 1, x: 405, y: 800, fontSize: 11, align: 'l' },
    { key: 'record.date', label: '日期', page: 1, x: 405, y: 778, fontSize: 11, align: 'l' },
    { key: 'record.total', label: '总金额', page: 1, x: 405, y: 754, fontSize: 12, align: 'l' },
  ];
  if (kind === 'quote') {
    return [
      { key: 'pdf.record.id', label: '报价单号', page: 1, x: 171, y: 607, fontSize: 8, maxWidth: 100, align: 'l' },
      { key: 'record.date', label: '报价日期', page: 1, x: 388, y: 610, fontSize: 9, maxWidth: 80, align: 'l' },
      { key: 'quote.validity', label: '有效期', page: 1, x: 171, y: 574, fontSize: 8, maxWidth: 100, align: 'l' },
      { key: 'pdf.quote.paymentTerms', label: '付款条件', page: 1, x: 388, y: 574, fontSize: 8, maxWidth: 150, align: 'l' },
      { key: 'customer.name', label: '客户公司', page: 1, x: 128, y: 510, fontSize: 8, maxWidth: 140, align: 'l' },
      { key: 'customer.country', label: '客户国家', page: 1, x: 128, y: 495, fontSize: 8, maxWidth: 140, align: 'l' },
      { key: 'pdf.customer.contact', label: '客户联系人', page: 1, x: 128, y: 480, fontSize: 8, maxWidth: 140, align: 'l' },
      { key: 'customer.email', label: '客户邮箱', page: 1, x: 128, y: 465, fontSize: 8, maxWidth: 140, align: 'l' },
      { key: 'pdf.customer.address', label: '客户地址', page: 1, x: 128, y: 450, fontSize: 8, maxWidth: 145, align: 'l' },
      { key: 'line.1.no', label: '序号', page: 1, x: 67, y: 368, fontSize: 7, maxWidth: 20, align: 'c' },
      { key: 'line.1.model', label: '型号', page: 1, x: 91, y: 368, fontSize: 7, maxWidth: 52, align: 'l' },
      { key: 'line.1.description', label: '描述', page: 1, x: 159, y: 368, fontSize: 7, maxWidth: 170, align: 'l' },
      { key: 'line.1.quantity', label: '数量', page: 1, x: 349, y: 368, fontSize: 7, maxWidth: 36, align: 'l' },
      { key: 'pdf.line.1.unitPrice', label: '单价', page: 1, x: 430, y: 368, fontSize: 7, maxWidth: 52, align: 'r' },
      { key: 'pdf.line.1.amount', label: '小计', page: 1, x: 514, y: 368, fontSize: 7, maxWidth: 52, align: 'r' },
      { key: 'line.2.no', label: '序号2', page: 1, x: 67, y: 356, fontSize: 7, maxWidth: 20, align: 'c' },
      { key: 'line.2.model', label: '型号2', page: 1, x: 91, y: 356, fontSize: 7, maxWidth: 52, align: 'l' },
      { key: 'line.2.description', label: '描述2', page: 1, x: 159, y: 356, fontSize: 7, maxWidth: 170, align: 'l' },
      { key: 'line.2.quantity', label: '数量2', page: 1, x: 349, y: 356, fontSize: 7, maxWidth: 36, align: 'l' },
      { key: 'pdf.line.2.unitPrice', label: '单价2', page: 1, x: 430, y: 356, fontSize: 7, maxWidth: 52, align: 'r' },
      { key: 'pdf.line.2.amount', label: '小计2', page: 1, x: 514, y: 356, fontSize: 7, maxWidth: 52, align: 'r' },
      { key: 'line.3.no', label: '序号3', page: 1, x: 67, y: 344, fontSize: 7, maxWidth: 20, align: 'c' },
      { key: 'line.3.model', label: '型号3', page: 1, x: 91, y: 344, fontSize: 7, maxWidth: 52, align: 'l' },
      { key: 'line.3.description', label: '描述3', page: 1, x: 159, y: 344, fontSize: 7, maxWidth: 170, align: 'l' },
      { key: 'line.3.quantity', label: '数量3', page: 1, x: 349, y: 344, fontSize: 7, maxWidth: 36, align: 'l' },
      { key: 'pdf.line.3.unitPrice', label: '单价3', page: 1, x: 430, y: 344, fontSize: 7, maxWidth: 52, align: 'r' },
      { key: 'pdf.line.3.amount', label: '小计3', page: 1, x: 514, y: 344, fontSize: 7, maxWidth: 52, align: 'r' },
      { key: 'pdf.record.subtotal', label: '产品小计', page: 1, x: 526, y: 322, fontSize: 8, maxWidth: 82, align: 'r' },
      { key: 'pdf.record.freight', label: '运费', page: 1, x: 526, y: 294, fontSize: 8, maxWidth: 82, align: 'r' },
      { key: 'pdf.record.total', label: '总计', page: 1, x: 526, y: 242, fontSize: 10, maxWidth: 82, align: 'r' },
      { key: 'quote.priceTerms', label: '价格条件', page: 1, x: 71, y: 200, fontSize: 8, maxWidth: 430, align: 'l' },
      { key: 'quote.paymentTerms', label: '付款条件条款', page: 1, x: 71, y: 187, fontSize: 8, maxWidth: 430, align: 'l' },
      { key: 'quote.leadTime', label: '交期', page: 1, x: 71, y: 173, fontSize: 8, maxWidth: 430, align: 'l' },
      { key: 'quote.warranty', label: '质保', page: 1, x: 71, y: 160, fontSize: 8, maxWidth: 430, align: 'l' },
      { key: 'quote.certification', label: '认证', page: 1, x: 71, y: 147, fontSize: 8, maxWidth: 430, align: 'l' },
      { key: 'quote.packaging', label: '包装', page: 1, x: 71, y: 133, fontSize: 8, maxWidth: 430, align: 'l' },
      { key: 'quote.validity', label: '报价有效期条款', page: 1, x: 71, y: 120, fontSize: 8, maxWidth: 430, align: 'l' },
      { key: 'quote.note', label: '备注', page: 1, x: 71, y: 107, fontSize: 8, maxWidth: 430, align: 'l' },
    ];
  }
  if (kind === 'order') {
    return common.concat([
      { key: 'order.po', label: '客户 PO 号', page: 1, x: 42, y: 744, fontSize: 11, align: 'l' },
      { key: 'order.delivery', label: '交付日期', page: 1, x: 42, y: 720, fontSize: 11, align: 'l' },
      { key: 'order.status', label: '订单状态', page: 1, x: 42, y: 696, fontSize: 11, align: 'l' },
      { key: 'record.lines', label: '订单明细', page: 1, x: 40, y: 620, fontSize: 10, align: 'l', maxWidth: 500, multi: true },
    ]);
  }
  return common.concat([
    { key: 'document.type', label: '单据类型', page: 1, x: 42, y: 744, fontSize: 11, align: 'l' },
    { key: 'document.language', label: '输出语言', page: 1, x: 42, y: 720, fontSize: 11, align: 'l' },
    { key: 'order.id', label: '关联订单', page: 1, x: 42, y: 696, fontSize: 11, align: 'l' },
    { key: 'record.lines', label: '单据明细', page: 1, x: 40, y: 620, fontSize: 10, align: 'l', maxWidth: 500, multi: true },
  ]);
}

function documentDetail(id) {
  const d=documents.find(x=>x.id===id);
  if(!d)return;
  const sourceOrder=orders.find(order=>order.id===d.order); const lines=d.lines?.length?d.lines:businessLines(sourceOrder||{});
  const previewRows=lines.map(line=>`<tr><td style="padding:9px 7px">${escapeHTML(line.productName||lineProduct(line)?.name||line.productId)}</td><td style="text-align:center">${Number(line.quantity)}</td><td style="text-align:center">${formatMoney(line.unitPrice)}</td><td style="text-align:right">${formatMoney(line.amount??lineSubtotal(line))}</td></tr>`).join('');
  openDrawer({title:d.id,eyebrow:`${d.type} / 单据预览`,body:`<div class="spread"><span>${badge(d.status)}</span><div class="inline-actions"><button class="button small" data-action="edit-document" data-id="${escapeAttr(d.id)}">${icon('pencil')}编辑</button><button class="button danger small" data-action="delete-document" data-id="${escapeAttr(d.id)}">${icon('trash-2')}删除</button><button class="button primary small" data-action="download-document" data-id="${escapeAttr(d.id)}">${icon('file-down')}下载文件</button></div></div><div class="panel document-preview-paper" style="margin-top:15px;background:#edf1f5;color:#1b2634;min-height:520px;padding:28px"><div style="border-bottom:2px solid #29394b;padding-bottom:14px"><strong style="font-size:19.8px">STA-100</strong><span style="float:right;font-size:19.8px">${escapeHTML(d.type)}</span></div><div style="display:grid;grid-template-columns:1fr 1fr;gap:20px;margin-top:20px;font-size:11px"><div><strong>Bill To</strong><p>${escapeHTML(d.customer)}<br>Customer address snapshot</p></div><div><strong>Document</strong><p>${escapeHTML(d.id)}<br>Order ${escapeHTML(d.order)}</p></div></div><table style="width:100%;border-collapse:collapse;margin-top:22px;font-size:9.9px"><tr style="border-bottom:1px solid #8793a1"><th style="text-align:left;padding:7px">Item</th><th>Qty</th><th>Rate</th><th>Amount</th></tr>${previewRows}</table><div style="margin-top:18px;text-align:right"><strong>Total ${escapeHTML(d.value||sourceOrder?.value||formatMoney(lines.reduce((sum,line)=>sum+lineSubtotal(line),0)))}</strong></div></div>`});
}

function newProductForm(product) {
  const p=product||{};
  state.formContext={type:'product',id:p.id||''};
  openModal({title:product?'编辑产品':'新建产品',eyebrow:'产品主数据',body:`<div class="form-grid">${inputField('产品名称',p.name||'',true,false,'text','productName')}${inputField('产品编码',p.id||'',true,false,'text','productID')}${selectField('产品类别',['智能设备','智能骑行','整车方案','配件','服务'].map(value=>({value,label:value})),false,'productCategory',p.category||'智能设备')}${selectField('状态',[{value:'Active',label:'已启用 Active'},{value:'Review',label:'待审核 Review'},{value:'Inactive',label:'已停用 Inactive'}],false,'productStatus',p.status||'Active')}${inputField('制造商',p.manufacturer||'STRATRONIX',false,false,'text','productManufacturer')}${inputField('HS CODE',p.hs||'',true,false,'text','productHS')}${inputField('库存量',p.stock||'0',false,false,'number','productStock')}${inputField('默认单价',p.price||'',true,false,'text','productPrice')}${inputField('产品描述',p.desc||'',false,true,'text','productDescription')}${inputField('标签','欧洲 / 智能设备',false,true,'text','productTags')}</div>`,footer:formFooter(product?'保存修改':'创建产品','save-product')});
}

async function saveProduct() {
  const name=formText('productName'); const id=formText('productID'); if(!name||!id){toast('保存失败','产品名称和编码为必填项。','warning');return;}
  const existing=products.find(p=>p.id===state.formContext?.id);
  const payload={...(existing||{}),id,name,category:formText('productCategory'),manufacturer:formText('productManufacturer'),hs:formText('productHS'),stock:formNumber('productStock'),price:formText('productPrice'),desc:formText('productDescription'),tags:formText('productTags'),status:formText('productStatus')||existing?.status||'Active'};
  try { const record=await apiFetch(existing?`/api/v1/products/${encodeURIComponent(existing.id)}`:'/api/v1/products',{method:existing?'PATCH':'POST',body:JSON.stringify(payload)}); upsertRecord(products,record); closeModal(); renderPage(); toast(existing?'产品已更新':'产品已创建',`${record.name} 已保存到本地数据库。`); }
  catch(error) { toast('保存失败',error.message,'warning'); }
}
async function deleteProduct(id) { if(!window.confirm('确定停用该产品吗？'))return; try { await apiFetch(`/api/v1/products/${encodeURIComponent(id)}`,{method:'DELETE'}); const product=products.find(item=>item.id===id); if(product)product.status='Inactive'; closeDrawer(); renderPage(); toast('产品已停用','产品主数据已更新。'); } catch(error) { toast('停用失败',error.message,'warning'); } }

function productImportModal() {
  openModal({title:'批量导入产品',eyebrow:'产品库 / 文件导入',body:`<input id="productImportInput" type="file" accept=".xlsx,.csv" hidden><div class="upload-zone"><div><span class="upload-icon">${icon('file-up')}</span><h3>选择产品导入文件</h3><p>支持 XLSX 或 CSV。建议字段：产品编码、产品名称、类别、HS CODE、销售价、库存、状态、制造商、描述、标签。</p><button type="button" class="button primary" data-action="choose-product-import">${icon('folder-open')}选择文件</button></div></div>`,footer:`<button class="button" data-action="close-modal">关闭</button>`});
  document.getElementById('productImportInput')?.addEventListener('change',async event=>{
    const file=event.target.files?.[0];if(!file)return;
    const form=new FormData();form.append('file',file);
    try {await apiFetch('/api/v1/products/import',{method:'POST',body:form});}
    catch(error){toast('产品批量导入暂不可用',error.message,'warning');}
  });
}

function customerOCRModal() {
  openModal({title:'识别客户名片或照片',eyebrow:'客户档案 / OCR',body:`<input id="customerOCRInput" type="file" accept="image/jpeg,image/png,image/webp" hidden><div class="upload-zone"><div><span class="upload-icon">${icon('scan-line')}</span><h3>选择客户名片或照片</h3><p>图片只会提交到本机 Go 接口；OCR 引擎、字段映射和置信度规则尚待确认。</p><button type="button" class="button primary" data-action="choose-customer-ocr">${icon('image-up')}选择图片</button></div></div>`,footer:`<button class="button" data-action="close-modal">关闭</button>`});
  document.getElementById('customerOCRInput')?.addEventListener('change',async event=>{
    const file=event.target.files?.[0];if(!file)return;
    const form=new FormData();form.append('file',file);
    try {await apiFetch('/api/v1/accounts/ocr',{method:'POST',body:form});}
    catch(error){toast('图片识别暂不可用',error.message,'warning');}
  });
}

function dateFilterForm(module) {
  const isQuote=module==='quote';
  const from=isQuote?state.quoteDateFrom:state.orderDateFrom;
  const to=isQuote?state.quoteDateTo:state.orderDateTo;
  openModal({title:isQuote?'报价有效期筛选':'订单交付日期筛选',eyebrow:'日期范围',body:`<div class="form-grid">${inputField('开始日期',from,false,false,'date','dateFilterFrom')}${inputField('结束日期',to,false,false,'date','dateFilterTo')}</div>`,footer:`<button class="button" data-action="close-modal">取消</button><button class="button ghost" data-action="apply-date-filter" data-module="${module}" data-clear="true">清除</button><button class="button primary" data-action="apply-date-filter" data-module="${module}">${icon('check')}应用</button>`});
}

function applyDateFilter(module, clear=false) {
  const from=clear?'':formText('dateFilterFrom');
  const to=clear?'':formText('dateFilterTo');
  if(from&&to&&from>to){toast('日期范围无效','开始日期不能晚于结束日期。','warning');return;}
  if(module==='quote'){state.quoteDateFrom=from;state.quoteDateTo=to;}else{state.orderDateFrom=from;state.orderDateTo=to;}
  closeModal();renderPage();
}

function productDetail(id) {
  const p=products.find(x=>x.id===id);
  if(!p)return;
  const quoteRefs = quotes.filter(q => businessLines(q).some(line => line.productId === p.id || line.productName === p.name));
  const orderRefs = orders.filter(o => businessLines(o).some(line => line.productId === p.id || line.productName === p.name));
  const docRefs = documents.filter(d => businessLines(d).some(line => line.productId === p.id || line.productName === p.name));
  const renderRefs = (title, empty, rows) => `<div class="divider-title" style="margin:18px 0 10px">${title}</div><div class="related-list">${rows.length ? rows.slice(0,5).map(row => row).join('') : `<div class="empty-state"><p>${empty}</p></div>`}</div>`;
  openDrawer({title:p.name,eyebrow:`产品 / ${p.id}`,body:`<div class="spread"><span class="badge ${p.status==='Active'?'green':p.status==='Inactive'?'neutral':'amber'}">${escapeHTML(productStatusLabel(p.status))}</span><div class="inline-actions"><button class="button small" data-action="edit-product" data-id="${escapeAttr(p.id)}">${icon('pencil')}编辑</button><button class="button danger small" data-action="delete-product" data-id="${escapeAttr(p.id)}">${icon('trash-2')}删除</button></div></div><div class="product-visual panel" style="margin-top:14px;aspect-ratio:16/6">${icon('cpu')}</div><div class="detail-grid" style="margin-top:14px">${[['产品编码',p.id],['产品类别',p.category],['HS CODE',p.hs],['销售价',p.price],['当前库存',String(p.stock)],['更新时间',p.updated||'未填写'],['状态',productStatusLabel(p.status)]].map(([l,v])=>`<div class="detail-field"><label>${l}</label><strong>${escapeHTML(v)}</strong></div>`).join('')}</div><div class="divider-title" style="margin:20px 0 12px">产品描述</div><p class="secondary-text" style="line-height:1.7">${escapeHTML(p.desc)}</p>${renderRefs('业务引用 - 报价单','暂无关联报价单',quoteRefs.map(q=>`<button class="related-record" data-action="quote-detail" data-id="${escapeAttr(q.id)}"><span>${icon('file-text')}<strong>${escapeHTML(q.id)}</strong></span><span>${escapeHTML(q.subject)}</span><span>${escapeHTML(q.value)}</span>${badge(q.status)}</button>`))}${renderRefs('业务引用 - 订单','暂无关联订单',orderRefs.map(o=>`<button class="related-record" data-action="order-detail" data-id="${escapeAttr(o.id)}"><span>${icon('package')}<strong>${escapeHTML(o.id)}</strong></span><span>${escapeHTML(o.customer)}</span><span>${escapeHTML(o.value)}</span>${badge(o.status)}</button>`))}${renderRefs('业务引用 - 单据','暂无关联单据',docRefs.map(d=>`<button class="related-record" data-action="document-detail" data-id="${escapeAttr(d.id)}"><span>${icon('file-check-2')}<strong>${escapeHTML(d.id)}</strong></span><span>${escapeHTML(d.type)}</span><span>${escapeHTML(d.status)}</span>${badge(d.status)}</button>`))}`});
}

function uploadFileModal() {
  state.selectedUploadFile=null;
  openModal({title:'上传私有数据',eyebrow:'数据库 / 文件处理',body:`<input id="privateFileInput" type="file" accept=".pdf,.docx,.xlsx,.csv,.txt,.md,.rtf,.xml,.html,.htm" hidden><div class="upload-zone" id="uploadZone"><div><span class="upload-icon">${icon('cloud-upload')}</span><h3>选择或拖入文件</h3><p>支持 PDF、DOCX、XLSX、CSV、TXT、MD、RTF、XML、HTML；单文件最大 25 MB。</p><button type="button" class="button primary" data-action="choose-file">选择文件</button><div id="selectedPrivateFile"></div></div></div><div class="form-grid" style="margin-top:14px"><div class="form-field"><label>数据区</label><input class="input" value="客户私有数据（本机）" readonly></div>${selectField('主分类',['自动识别','合同','报价单','产品手册','法规','产品资料','会议记录','客户资料','其它'],false,'privateFileCategory','自动识别')}${inputField('附加标签','',false,true,'text','privateFileTags')}<div class="form-field full"><small>文件会在本机解析、分块并建立向量索引；PDF 暂保存为待处理，需部署 OCR 或先转为可检索文本。</small></div></div>`,footer:formFooter('上传到本机','upload-private-file')});
  const zone=document.getElementById('uploadZone');
  ['dragenter','dragover'].forEach(ev=>zone.addEventListener(ev,e=>{e.preventDefault();zone.classList.add('dragover')}));
  zone.addEventListener('dragleave',e=>{e.preventDefault();zone.classList.remove('dragover')});
  zone.addEventListener('drop',e=>{e.preventDefault();zone.classList.remove('dragover');selectPrivateFile(e.dataTransfer?.files?.[0])});
  document.getElementById('privateFileInput').addEventListener('change',e=>selectPrivateFile(e.target.files?.[0]));
}

function selectPrivateFile(file) {
  if(!file)return;
  const allowed=/\.(pdf|docx|xlsx|csv|txt|md|rtf|xml|html?|htm)$/i;
  if(!allowed.test(file.name)){toast('文件格式不支持','请选择页面列出的文件格式。','warning');return;}
  if(file.size>25*1024*1024){toast('文件过大','单文件不能超过 25 MB。','warning');return;}
  state.selectedUploadFile=file;
  const target=document.getElementById('selectedPrivateFile');
  if(target)target.innerHTML=`<div class="upgrade-file" style="margin-top:12px"><span class="upload-icon">${icon('file-check-2')}</span><div><strong>${escapeHTML(file.name)}</strong><small>${formatBytes(file.size)} · 等待上传</small></div></div>`;
  applyIcons();
}

async function uploadPrivateFile() {
  const file=state.selectedUploadFile;
  if(!file){toast('请选择文件','需要先选择或拖入一个文件。','warning');return;}
  const form=new FormData();
  form.append('file',file);
  form.append('category',formText('privateFileCategory'));
  form.append('tags',formText('privateFileTags'));
  try {
    const result=await apiFetch('/api/v1/private-files/upload',{method:'POST',body:form});
    upsertRecord(files,result.item);
    state.selectedUploadFile=null;
    closeModal();renderPage();toast('文件已保存到本机',`${result.item.name} 当前状态：${result.item.status}`);
  } catch(error) { toast('文件上传失败',error.message,'warning'); }
}

function filePreview(id) {
  const f=files.find(x=>x.id===id);
  if (!f) return;
  const previewable=f.mime==='application/pdf'||String(f.mime||'').startsWith('image/');
  const preview=previewable?`<iframe title="${escapeAttr(f.name)}" src="/api/v1/private-files/${encodeURIComponent(f.id)}/content" style="width:100%;height:520px;border:1px solid var(--line);margin-top:16px;background:white"></iframe>`:`<div class="empty-state panel" style="margin-top:16px">${icon('file-search')}<div><h3>当前格式不支持内嵌预览</h3><p>可以下载原文件；摘要和索引需等待客户数据格式确认。</p><button class="button small" data-action="file-summary" data-id="${escapeAttr(f.id)}">${icon('sparkles')}查看摘要状态</button></div></div>`;
  openDrawer({title:f.name,eyebrow:`${f.category} / 在线预览`,body:`<div class="spread"><span>${badge(f.status)}</span><div class="inline-actions"><button class="button small" data-action="file-download" data-id="${escapeAttr(f.id)}">${icon('download')}下载</button><button class="button small" data-action="file-edit" data-id="${escapeAttr(f.id)}">${icon('pencil')}编辑信息</button></div></div><div class="detail-grid" style="margin-top:15px">${[['主分类',f.category],['来源',f.source],['大小',f.size],['更新时间',f.updated],['标签',(f.tags||[]).join(' / ')||'无'],['索引状态',f.status]].map(([l,v])=>`<div class="detail-field"><label>${l}</label><strong>${escapeHTML(v)}</strong></div>`).join('')}</div>${preview}`});
}

function fileDownload(id) {
  const f = files.find(item => item.id === id);
  if (!f) return;
  window.location.assign(`/api/v1/private-files/${encodeURIComponent(f.id)}/download`);
}

function fileEdit(id) {
  const f = files.find(item => item.id === id);
  if (!f) return;
  state.formContext={type:'private-file',id:f.id};
  openModal({ title: '编辑文件信息', eyebrow: '数据库 / 文件元数据', body: `<div class="form-grid">${inputField('文件名',f.name,true,true,'text','privateFileName')}${selectField('主分类',['待分类','产品手册','合同','报价单','法规','产品资料','会议记录','客户资料','其它'],false,'privateFileEditCategory',f.category)}${inputField('标签',(f.tags||[]).join(' / '),false,true,'text','privateFileEditTags')}${inputField('来源',f.source,false,true,'text','privateFileSource')}</div>`, footer: formFooter('保存信息','save-file-metadata') });
}

async function saveFileMetadata() {
  const f=files.find(item=>item.id===state.formContext?.id);if(!f)return;
  const payload={...f,name:formText('privateFileName'),category:formText('privateFileEditCategory'),tags:formText('privateFileEditTags').split(/[、,，/]/).map(value=>value.trim()).filter(Boolean),source:formText('privateFileSource')};
  if(!payload.name||!payload.category){toast('保存失败','文件名和主分类不能为空。','warning');return;}
  try {const record=await apiFetch(`/api/v1/private-files/${encodeURIComponent(f.id)}`,{method:'PATCH',body:JSON.stringify(payload)});upsertRecord(files,record);closeModal();closeDrawer();renderPage();toast('文件信息已更新',record.name);}
  catch(error){toast('保存失败',error.message,'warning');}
}

async function archivePrivateFile(id) {
  const f=files.find(item=>item.id===id);if(!f||!window.confirm(`确定删除本机文件“${f.name}”吗？此操作会同时删除保存的原始文件。`))return;
  try {await apiFetch(`/api/v1/private-files/${encodeURIComponent(id)}`,{method:'DELETE'});removeRecord(files,id);closeModal();closeDrawer();renderPage();toast('文件已删除',f.name);}
  catch(error){toast('删除失败',error.message,'warning');}
}

async function reindexPrivateFile(id) {
  try {const result=await apiFetch(`/api/v1/private-files/${encodeURIComponent(id)}/reindex`,{method:'POST',body:'{}'});upsertRecord(files,result.item);closeModal();renderPage();toast('重新索引请求已记录',result.todo,'warning');}
  catch(error){toast('重新索引失败',error.message,'warning');}
}

async function fileSummary(id) {
  const f=files.find(item=>item.id===id);if(!f)return;
  try {
    const result=await apiFetch(`/api/v1/private-files/${encodeURIComponent(id)}/summary`);
    const document=result.document||{};
    const detail=document.chunks?`${document.chunks} 个索引片段，来源更新时间 ${document.sourceUpdatedAt||'待核实'}`:(result.message||'暂无索引详情');
    toast(result.status==='indexed'?'知识库索引正常':'知识库索引待处理',detail,result.status==='indexed'?'success':'warning');
  }
  catch(error){toast('摘要暂不可用',error.message,'warning');}
}

function stripSTA100Result(value) {
  return String(value || '')
    .replace(/\[STA100_RESULT\][\s\S]*?(?:\[\/STA100_RESULT\]?|$)/g, '')
    .replace(/\{\s*"type"\s*:\s*"(?:news|recommendations)"\s*,\s*"items"\s*:\s*\[[\s\S]*?\]\s*\}/g, '')
    .trim();
}

function cleanVisibleText(value, fallback='暂无内容') {
  const text = stripSTA100Result(value).replace(/\s{3,}/g, ' ').trim();
  return text || fallback;
}

function isRecommendationPlaceholder(item={}) {
  const title = String(item.title || '').trim();
  const type = String(item.type || '').trim();
  const desc = String(item.desc || '').trim();
  const content = cleanVisibleText(item.content || '', '');
  const dataStatus = String(item.dataStatus || '').toLowerCase();
  // A real narrative may mention local business data as its evidence source.
  // Do not discard it as a prompt/status placeholder when it has a long body.
  if ((dataStatus === 'generated_narrative' || dataStatus === 'generated_section') && content.length >= 80) return false;
  if (isMetadataTitle(title)) return true;
  if (dataStatus !== 'generated_narrative' && dataStatus !== 'generated_section' && content.length < 120) return true;
  if (!title || title.includes('[STA100_RESULT]') || title.includes('**')) return true;
  if (type.includes('证据缺失') || type.includes('格式说明')) return true;
  return [
    '检索源摘要',
    '运营信号 / 用户偏好',
    '本地业务数据',
    '关注国家 / 主题配置',
    '未随请求附带',
    '没有业务数据文件',
  ].some(marker => title.includes(marker) || desc.includes(marker)) || desc.includes('[STA100_RESULT]');
}

function isNewsPlaceholder(item={}) {
  const title = String(item.title || '').trim();
  const category = String(item.category || '').trim();
  const source = String(item.source || '').trim();
  const summary = String(item.summary || '').trim();
  const dataStatus = String(item.dataStatus || '').toLowerCase();
  if (isMetadataTitle(title)) return true;
  if (!String(item.content || '').trim() && summary.includes('详情请结合来源复核')) return true;
  if (dataStatus !== 'generated_narrative' && dataStatus !== 'generated_section') {
    const contentLength = cleanVisibleText(item.content || '', '').length;
    const summaryLength = cleanVisibleText(item.summary || '', '').length;
    if (contentLength < 80 && summaryLength < 30) return true;
  }
  if (!title || title.includes('[STA100_RESULT]') || summary.includes('[STA100_RESULT]')) return true;
  if (title.includes('以上内容仅为') || title.includes('不构成可独立发布')) return true;
  return category === '备注' && source === 'OpenClaw Agent' && !String(item.sourceUrl || '').trim();
}

function isMetadataTitle(value='') {
  const text = String(value || '').trim().replace(/^[-*•]\s*/, '').replace(/^[*_`]+|[*_`]+$/g, '').trim();
  if (!text) return true;
  return /^(链接|来源|时间|发布时间|相关度|类型|分类)\s*[:：]/i.test(text) || /^(url|link|source|time|relevance|type|category)\s*:/i.test(text) || /^https?:\/\//i.test(text);
}

function recommendationTimestamp(item = {}) {
  const value = item.updatedAt || item.time || '';
  const date = new Date(String(value).replace(' ', 'T'));
  return Number.isNaN(date.getTime()) ? 0 : date.getTime();
}

function recommendationContentPriority(item = {}) {
  const content = recommendationContent(item);
  const dataStatus = String(item.dataStatus || '').toLowerCase();
  if (dataStatus === 'generated_narrative') return 3;
  if (dataStatus === 'generated_section') return 2;
  if (content.length >= 120) return 2;
  if (content.length > 0) return 1;
  return 0;
}

function visibleRecommendations() {
  return recommendations
    .filter(item => !isRecommendationPlaceholder(item))
    .sort((a, b) => {
      const contentPriority = recommendationContentPriority(b) - recommendationContentPriority(a);
      if (contentPriority !== 0) return contentPriority;
      return recommendationTimestamp(b) - recommendationTimestamp(a);
    });
}

function visibleNewsItems() {
  return news.filter(item => !isNewsPlaceholder(item));
}

function newsItemMatchesFilter(item = {}, category = '全部') {
  const label = String(category || '全部').trim();
  if (label === '全部') return true;
  // 优先精确匹配 category 字段
  const itemCategory = String(item.category || '').trim().toLowerCase();
  if (itemCategory === label.toLowerCase()) return true;
  // 再匹配标题和摘要中的关键字
  const text = [item.title, item.summary, item.content, item.source, item.relevance]
    .map(value => cleanVisibleText(value, ''))
    .join(' ')
    .toLowerCase();
  const terms = {
    '欧洲市场': ['europe', '欧洲', '德国', '法国', '意大利', '西班牙', '荷兰', '波兰', '比利时', '瑞典', '奥地利', '挪威', '丹麦', '芬兰', '葡萄牙', '捷克', '匈牙利', '北欧', '欧盟'],
    '法规': ['法规', '规则', '监管', '合规', '政策', 'directive', 'regulation', 'eur-lex', '电池法', '反倾销', '认证', '尽职调查'],
    '智能骑行': ['智能骑行', 'e-bike', 'ebike', '电助力', '电动自行车', '智能设备', '码表', '功率计', 'gps', '传感器', '电子变速'],
    '渠道': ['渠道', '经销商', '分销', 'dealer', 'distribution', 'retail', '零售', '代理', '门店', '售后'],
    '产品': ['产品', '新品', 'launch', '发布', '组件', '电池', '电机', '整车', '配件', '车架', '轮胎', '传动', '头盔'],
  }[label] || [label];
  return terms.some(term => text.includes(String(term).toLowerCase()));
}

function newsContentBlocks(item = {}) {
  const summary = normalizeNewsBody(item.summary || '');
  let content = normalizeNewsBody(item.content || item.body || item.detail || '');
  if (!content) return { summary, content: '' };
  if (!summary) return { summary: '', content };

  const normalizedSummary = summary.replace(/\s+/g, ' ').trim();
  const normalizedContent = content.replace(/\s+/g, ' ').trim();
  if (normalizedContent === normalizedSummary || normalizedSummary.includes(normalizedContent)) {
    return { summary, content: '' };
  }
  // When the full body starts by repeating the summary, remove only that
  // repeated prefix and keep the remaining article detail.
  if (normalizedContent.startsWith(normalizedSummary)) {
    const compactSummary = normalizedSummary.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    content = content.replace(new RegExp(`^\\s*${compactSummary}\\s*`, 'i'), '').trim();
  }
  if (!content || content.replace(/\s+/g, ' ').trim() === normalizedSummary) {
    return { summary, content: '' };
  }
  return { summary, content };
}

function normalizeNewsBody(value = '') {
  const text = cleanVisibleText(value, '')
    .replace(/(?:摘要|完整内容|详细内容|正文|内容|详情)\s*[:：]\s*/g, '\n')
    .trim();
  if (!text) return '';
  const lines = text.split(/\r?\n/);
  const seen = new Set();
  return lines.filter(line => {
    const normalized = line.replace(/\s+/g, ' ').trim();
    if (!normalized) return true;
    if (/^(?:摘要|完整内容|详细内容|正文|内容|详情)\s*[:：]?$/i.test(normalized)) return false;
    if (seen.has(normalized)) return false;
    seen.add(normalized);
    return true;
  }).join('\n').trim();
}

function detailTextBlock(value) {
  const text = cleanVisibleText(value);
  const blocks = [];
  let paragraph = [];
  let listType = '';
  let listItems = [];
  const flushParagraph = () => {
    if (paragraph.length) {
      blocks.push(`<p>${escapeHTML(paragraph.join('\n')).replace(/\n/g, '<br>')}</p>`);
      paragraph = [];
    }
  };
  const flushList = () => {
    if (!listItems.length) return;
    const tag = listType === 'ordered' ? 'ol' : 'ul';
    blocks.push(`<${tag} class="detail-content-list">${listItems.map(line => `<li>${escapeHTML(line)}</li>`).join('')}</${tag}>`);
    listType = '';
    listItems = [];
  };
  text.split('\n').forEach(rawLine => {
    const line = rawLine.trim();
    if (!line) {
      flushParagraph();
      flushList();
      return;
    }
    const heading = line.match(/^#{2,4}\s+(.+)$/);
    if (heading) {
      flushParagraph();
      flushList();
      blocks.push(`<h3 class="detail-content-heading">${escapeHTML(heading[1])}</h3>`);
      return;
    }
    if (/^-{3,}$/.test(line)) {
      flushParagraph();
      flushList();
      blocks.push('<hr class="detail-content-divider">');
      return;
    }
    const bullet = line.match(/^[-*•]\s+(.+)$/);
    const ordered = line.match(/^\d+[.)]\s+(.+)$/);
    if (bullet || ordered) {
      flushParagraph();
      const nextType = ordered ? 'ordered' : 'unordered';
      if (listType && listType !== nextType) flushList();
      listType = nextType;
      listItems.push((bullet || ordered)[1]);
      return;
    }
    flushList();
    paragraph.push(line);
  });
  flushParagraph();
  flushList();
  return blocks.join('');
}

function recommendationContent(item = {}) {
  const candidates = [item.detail, item.content, item.summary, item.body, item.why, item.reason, item.desc]
    .map(value => cleanVisibleText(value, ''))
    .filter(Boolean)
    .sort((a, b) => b.length - a.length);
  const merged = [];
  for (const candidate of candidates) {
    const normalized = candidate.replace(/[.…]+$/g, '').trim();
    if (merged.some(existing => existing.includes(candidate) || (normalized.length >= 24 && existing.includes(normalized)))) continue;
    merged.push(candidate);
  }
  return merged.join('\n\n') || '当前推荐未返回详细内容，请结合来源和关注条件人工复核。';
}

function recommendationPreview(item = {}) {
  const text = cleanVisibleText(recommendationContent(item), '当前推荐未返回详细内容。')
    .replace(/\s+/g, ' ')
    .trim();
  const limit = 220;
  return text.length > limit ? `${text.slice(0, limit)}…` : text;
}

function recommendationDisplayTitle(item = {}) {
  const title = cleanVisibleText(item.title, '推荐详情');
  if (title.length <= 48) return title;
  const split = title.match(/^([^:：]{2,24})[:：]\s*(.+)$/);
  if (split) return split[1];
  return `${title.slice(0, 46)}…`;
}

function newsFullContent(item = {}) {
  return cleanVisibleText(item.content || item.summary || item.body || item.detail, '当前新闻没有返回可展示的详细内容。');
}

function newsPreview(item = {}, limit = 180) {
  const text = cleanVisibleText(item.summary || item.content || item.body || item.detail, '暂无摘要。')
    .replace(/\s+/g, ' ')
    .trim();
  return text.length > limit ? `${text.slice(0, limit)}…` : text;
}

function humanDataStatusLabel(value) {
  switch (String(value || '').trim().toLowerCase()) {
    case 'generated_narrative':
      return '智能体长文摘要';
    case 'generated_section':
      return '智能体摘要拆分条目';
    case 'generated':
      return '智能体结构化结果';
    case 'system_defaults_only':
      return '系统默认配置';
    case 'local_business_data':
      return '本地业务数据';
    case 'cached':
      return '本机缓存';
    default:
      return cleanVisibleText(value, '未标记');
  }
}

function recommendationDetail(id) {
  const displayItems = visibleRecommendations();
  const r = displayItems.find(item => item.id === id) || displayItems[0];
  if (!r) return;
  const title = cleanVisibleText(r.title, '推荐详情');
  let why = cleanVisibleText(r.why || r.reason || '', '');
  let detail = cleanVisibleText(r.detail || r.content || '', '');
  if (why && detail && why.replace(/\s+/g, ' ').trim() === detail.replace(/\s+/g, ' ').trim()) {
    why = '';
  }
  const content = recommendationContent(r);
  const basis = [
    ['关注国家', state.newsCountries || '未配置'],
    ['关注主题', state.newsTopics || '未配置'],
    ['指定来源', state.newsSources || '未配置'],
    ['生成方式', r.generatedBy || '本地业务数据整理后调用 OpenClaw 推荐 Agent'],
  ];
  const sourceAction = r.sourceUrl ? `<div class="inline-actions" style="margin-top:16px"><button class="button" data-action="recommend-source-link" data-id="${escapeAttr(r.id)}">${icon('external-link')}查看原文</button></div>` : '';
  const contentBody = why || detail ? `<div class="recommendation-detail-stack">${why ? `<section class="recommendation-detail-block"><div class="detail-content-label">为什么推荐</div><div class="recommendation-detail-summary">${detailTextBlock(why)}</div></section>` : ''}${detail ? `<section class="recommendation-detail-block"><div class="detail-content-label">详情</div><div class="recommendation-detail-summary">${detailTextBlock(detail)}</div></section>` : ''}</div>` : `<div class="recommendation-detail-summary">${detailTextBlock(content)}</div>`;
  openDrawer({title,eyebrow:`${r.type || '为你推荐'} / ${r.source || 'OpenClaw Agent'}`,body:`<div class="recommendation-detail-topline"><span class="badge blue">${escapeHTML(r.type||'推荐')}</span><span class="secondary-text">${escapeHTML(overviewTime(r.updatedAt || r.time || ''))}</span></div><article class="recommendation-detail-content"><h2>${escapeHTML(title)}</h2><div class="detail-content-label">推荐内容</div>${contentBody}</article><div class="divider-title" style="margin:20px 0 12px">推荐依据</div><div class="detail-grid">${basis.map(([l,v])=>`<div class="detail-field"><label>${l}</label><strong>${escapeHTML(v)}</strong></div>`).join('')}</div><div class="divider-title" style="margin:20px 0 12px">来源信息</div><div class="detail-grid">${[['来源',r.source||'未返回'],['更新时间',overviewTime(r.updatedAt || r.time || '')],['类型',r.type||'未返回'],['原文链接',r.sourceUrl||'未返回'],['生成状态',humanDataStatusLabel(r.dataStatus)]].map(([l,v])=>`<div class="detail-field"><label>${l}</label><strong>${escapeHTML(v)}</strong></div>`).join('')}</div>${sourceAction}`});
}

function openRecommendationSource(id) {
  const item = visibleRecommendations().find(entry => entry.id === id);
  if (item?.sourceUrl) {
    window.open(item.sourceUrl, '_blank', 'noopener,noreferrer');
    return;
  }
  toast('原文链接未配置', '当前推荐没有返回来源 URL，已展示本机缓存的完整内容。', 'warning');
}

function newsDetail(title) {
  const displayItems = visibleNewsItems();
  const n=displayItems.find(x=>x.title===title)||displayItems[0];
  if (!n) return;
  const sourceAction = n.sourceUrl ? `<button class="button" data-action="news-source-link" data-title="${escapeAttr(n.title)}">${icon('external-link')}查看原文</button>` : `<span class="secondary-text">未返回原文链接，已展示本机缓存完整内容</span>`;
  const blocks = newsContentBlocks(n);
  const bodyParts = [];
  if (blocks.summary) {
    bodyParts.push(`<div class="recommendation-detail-content news-detail-content"><h2>${escapeHTML(cleanVisibleText(n.title,'新闻详情'))}</h2><div class="detail-content-label">摘要</div><div class="recommendation-detail-summary">${detailTextBlock(blocks.summary)}</div></div>`);
  }
  if (blocks.content) {
    bodyParts.push(`<div class="recommendation-detail-content news-detail-content"><div class="detail-content-label">完整内容</div><div class="recommendation-detail-summary">${detailTextBlock(blocks.content)}</div></div>`);
  }
  if (!bodyParts.length) {
    bodyParts.push(`<div class="recommendation-detail-content news-detail-content"><h2>${escapeHTML(cleanVisibleText(n.title,'新闻详情'))}</h2><div class="detail-content-label">内容</div><div class="recommendation-detail-summary">${detailTextBlock(cleanVisibleText(n.content || n.summary || '', '暂无可展示内容。'))}</div></div>`);
  }
  openDrawer({title:cleanVisibleText(n.title,'新闻详情'),eyebrow:`${n.category || '行业资讯'} / ${n.source || 'OpenClaw Agent'}`,body:`<div class="recommendation-detail-topline"><span class="badge green">相关度 ${escapeHTML(n.relevance||'待复核')}</span><span class="secondary-text">${escapeHTML(overviewTime(n.updatedAt || n.time || ''))}</span></div>${bodyParts.join('')}<div class="divider-title" style="margin:20px 0 12px">来源信息</div><div class="detail-grid">${[['来源',n.source||'未返回'],['获取时间',overviewTime(n.updatedAt || n.time || '')],['信息类别',n.category||'行业资讯'],['原文链接',n.sourceUrl||'未返回'],['生成方式',n.generatedBy||'OpenClaw 行业新闻 Agent'],['内容状态',humanDataStatusLabel(n.dataStatus)]].map(([l,v])=>`<div class="detail-field"><label>${l}</label><strong>${escapeHTML(v||'未返回')}</strong></div>`).join('')}</div><div class="inline-actions" style="margin-top:18px">${sourceAction}<button class="button primary" data-action="news-todo" data-title="${escapeAttr(n.title)}">${icon('list-plus')}生成待办</button></div>`});
}

async function refreshNews() {
  if (state.newsRefreshLoading) return;
  state.newsRefreshLoading = true;
  state.newsRefreshError = '';
  renderPage();
  try {
    const result = await apiFetch('/api/v1/news/refresh',{method:'POST',body:'{}'});
    if (Array.isArray(result.news)) replaceRecords(news, result.news);
    if (result.automation) state.overviewAutomation = result.automation;
    if (result.job) upsertRecord(scheduledJobs, result.job);
    renderPage();
  } catch (error) {
    state.newsRefreshError = error.message || text('新闻刷新失败', 'Failed to refresh news');
  } finally {
    state.newsRefreshLoading = false;
    renderPage();
  }
}

async function refreshRecommendations() {
  if (state.recommendRefreshLoading) return;
  state.recommendRefreshLoading = true;
  state.recommendRefreshError = '';
  renderPage();
  try {
    const result = await apiFetch('/api/v1/overview/recommendations/refresh', { method:'POST', body:'{}' });
    if (Array.isArray(result.recommendations)) replaceRecords(recommendations, result.recommendations);
    if (result.automation) state.overviewAutomation = result.automation;
    if (result.job) upsertRecord(scheduledJobs, result.job);
    renderPage();
  } catch (error) {
    state.recommendRefreshError = error.message || text('推荐刷新失败', 'Failed to refresh recommendations');
  } finally {
    state.recommendRefreshLoading = false;
    renderPage();
  }
}

function openNewsSource(title) {
  const item=news.find(entry=>entry.title===title);
  if(item?.sourceUrl){window.open(item.sourceUrl,'_blank','noopener,noreferrer');return;}
  toast('原文链接未配置','当前缓存记录没有来源 URL，待来源白名单和抓取规则确认后补充。','warning');
}

async function createNewsTodo(title) {
  try {
    const result=await apiFetch('/api/v1/tasks',{method:'POST',body:JSON.stringify({title:`跟进资讯：${title}`,source:'industry_news'})});
    await loadTasks(true);
    if (state.page === 'overview') renderPage();
    toast('待办已生成',result.message||`已创建：${title}`,'success');
  }
  catch(error){toast('待办暂不可生成',error.message,'warning');}
}

function currentModelConfiguration() {
  const model = document.getElementById('modelVersionSelect')?.value || state.modelDraftKey || '';
  const provider = document.getElementById('modelProviderSelect')?.value || state.modelProviderSelection || modelProvider(model);
  const apiKey = document.getElementById('modelAPIKey')?.value.trim() || '';
  const endpointMode = document.getElementById('modelEndpointMode')?.value || modelEndpointModeFor(provider);
  const baseModels = state.modelDraftMode === 'edit'
    ? configuredModelKeys().filter(key => key && key !== state.modelDraftOriginalKey)
    : configuredModelKeys();
  const selectedModels = model ? [...new Set([...baseModels, model])] : baseModels;
  // A normal save only records model configuration. The first model becomes
  // the default exclusively after its real connectivity test succeeds. Once
  // there is a default, adding another model must not replace it implicitly.
  // Renaming/editing the current default keeps that explicit user selection.
  const existingDefault = currentDefaultModelKey();
  const defaultModel = existingDefault && selectedModels.includes(existingDefault)
    ? existingDefault
    : (state.modelDraftMode === 'edit' && state.modelDraftOriginalKey === existingDefault ? model : '');
  return { model, provider, defaultModel, apiKey, endpointMode, selectedModels };
}

function validateModelConfiguration({model, provider, apiKey}, requireCredential = false) {
  if (!provider) {
    toast(text('无法保存', 'Cannot save'), text('请选择 Provider。', 'Choose a provider.'), 'warning');
    return false;
  }
  if (!model) {
    toast(text('无法保存', 'Cannot save'), text('请选择模型。', 'Choose a model.'), 'warning');
    return false;
  }
  if (modelProvider(model) !== provider) {
    toast(text('无法保存', 'Cannot save'), text('模型与 Provider 不一致。', 'Model and provider do not match.'), 'warning');
    return false;
  }
  const providerStatus = providerStatusesByKey().get(provider) || {};
  if (requireCredential && !apiKey && !(providerStatus.apiKeyConfigured && providerHasConfiguredModel(provider))) {
    toast(text('缺少 API Key / Token', 'Missing API key / token'), text('首次配置该 Provider 需要输入 API Key 或 Token。', 'The first setup for this provider requires an API key or token.'), 'warning');
    return false;
  }
  return true;
}

async function saveModelConfiguration(button, options = {}) {
	if (blockModelOperation()) return;
  const configuration = options.configuration || currentModelConfiguration();
  if (!validateModelConfiguration(configuration, options.validationOnly || state.modelDraftMode !== 'edit')) return;
  if (options.operationLocked) {
    if (!modelModalBusy()) return;
  } else {
    const operationToken = beginModelModalOperation('saving');
    if (!operationToken) return;
    options = {...options, operationToken};
  }
  const originalHTML = button.innerHTML;
  button.disabled = true;
  button.innerHTML = `${icon('loader-circle')}${options.validationOnly ? text('验证中','Validating') : text('保存中','Saving')}`;
  applyIcons();
  try {
    const saved = await apiFetch('/api/v1/settings/model', { method: 'PATCH', body: JSON.stringify(configuration) });
    state.modelTestResult=null;
    if (options.keepModalOpen) {
      state.modelDraftMode='edit';
      state.modelDraftOriginalKey=configuration.model;
      state.modelDraftKey=configuration.model;
      state.modelProviderSelection=configuration.provider;
      refreshModelConfigurationModal();
    } else {
      state.modelDraftMode='create';
      state.modelDraftFamilyKey='';
      state.modelDraftKey='';
      state.modelDraftOriginalKey='';
      closeModal();
      renderPage();
    }
    const activationWarning = String(saved.activationWarning || '').trim();
    monitorModelGatewaySync(saved.gatewaySyncState);
    toast(
      activationWarning
        ? text('模型已保存，OpenClaw 同步未完成', 'Model saved; OpenClaw synchronization is incomplete')
        : options.validationOnly ? text('OpenClaw 模型配置验证已保存', 'OpenClaw model configuration validated') : text('OpenClaw 模型配置已保存', 'OpenClaw model configuration saved'),
      activationWarning
        ? (state.lang === 'en' ? shortModelTestMessage(activationWarning) : activationWarning)
        : text('配置已保存。连通性和模型权限请点击“测试连通性”单独验证。', 'Configuration saved. Test connectivity separately to verify connectivity and model permissions.'),
      activationWarning ? 'warning' : 'success',
    );
    void Promise.all([
      loadOpenClawModels(true),
      loadOpenClawStatus(true).catch(() => null),
      loadSystemHealth(true).catch(() => null),
    ]).then(() => {
      if (isSettingsPage('model')) renderPage();
    }).catch(() => {});
  } catch (error) {
    button.disabled = false;
    button.innerHTML = originalHTML || `${icon('save')}${text('保存','Save')}`;
    applyIcons();
    toast(state.modelDraftMode === 'edit' ? text('模型配置更新失败', 'Model update failed') : text('模型配置保存失败', 'Model save failed'), error.message, 'warning');
  } finally {
    if (!options.operationLocked) endModelModalOperation(options.operationToken);
  }
}

async function testCurrentModelConfiguration(button) {
	if (blockModelOperation()) return;
  const configuration = currentModelConfiguration();
  if (!validateModelConfiguration(configuration, true)) return;
  const operationToken = beginModelModalOperation('testing');
  if (!operationToken) return;
  try {
    await testModelConnection(configuration, button);
  } finally {
    endModelModalOperation(operationToken);
  }
}

async function validateCurrentModelConfiguration(button) {
	if (blockModelOperation()) return;
  const configuration = currentModelConfiguration();
  if (!validateModelConfiguration(configuration, true)) return;
  const operationToken = beginModelModalOperation('validating');
  if (!operationToken) return;
  try {
    const result = await testModelConnection(configuration, button);
    if (result?.ok) await saveModelConfiguration(button, { configuration: {...configuration, preserveTestResult:true}, operationLocked:true });
  } finally {
    endModelModalOperation(operationToken);
  }
}

function startNewModelConfiguration() {
  if (blockModelOperation()) return;
  void openModelConfigurationFormWithProviders('create', '');
}

function editModelConfiguration(model) {
  if (blockModelOperation()) return;
  void openModelConfigurationFormWithProviders('edit', model);
}

async function deleteModelConfiguration(model) {
	if (blockModelOperation()) return;
  const modelInfo = findModelByKey(model);
  if (!window.confirm(text(`确认删除模型配置：${modelInfo?.name||model}？\n该操作只会从当前应用/OpenClaw 默认模型列表移除，不会回传或展示已保存 API Key。`, `Delete model configuration: ${modelInfo?.name||model}?\nThis only removes it from the current app/OpenClaw default model list. Saved API keys are not exposed or sent back.`))) return;
  const selectedModels = configuredModelKeys().filter(key=>key!==model);
  const defaultModel = defaultModelForKeys(selectedModels);
  // Credentials are shared by all models from the same provider. Clear them
  // only when this deletion removes the provider's final configured model.
  const deletedProvider = modelProvider(model);
  const providerStillUsed = selectedModels.some(key => modelProvider(key) === deletedProvider);
  try {
    await apiFetch('/api/v1/settings/model', { method:'PATCH', body: JSON.stringify({ model:'', defaultModel, provider:deletedProvider, apiKey:'', selectedModels, clearProviderCredentials: !providerStillUsed }) });
    if (state.modelDraftKey===model) {
      state.modelDraftMode='create';
      state.modelDraftFamilyKey='';
      state.modelDraftKey='';
      state.modelDraftOriginalKey='';
    }
    state.modelTestResult=null;
    await Promise.all([
      loadOpenClawModels(true),
      loadOpenClawStatus(true).catch(() => null),
      loadSystemHealth(true).catch(() => null),
    ]);
    renderPage();
    toast(text('模型配置已删除', 'Model configuration deleted'), modelInfo?.name||model, 'success');
  } catch(error) {
    toast(text('模型配置删除失败', 'Model configuration deletion failed'), error.message, 'warning');
  }
}

async function testConfiguredModel(model) {
	if (blockModelOperation()) return;
  const selectedModels = configuredModelKeys();
  const defaultModel = defaultModelForKeys(selectedModels, model);
  await testModelConnection({ model, defaultModel, apiKey:'', endpointMode:modelEndpointModeFor(modelProvider(model)), selectedModels });
}

async function testModelConnection(configuration={}, triggerButton=null) {
  if (state.modelTestLoading) return;
  state.modelTestLoading = true;
  state.testingModelKey = configuration.model || '';
  state.modelTestResult = null;
  if (triggerButton) {
    triggerButton.disabled = true;
    triggerButton.innerHTML = `${icon('loader-circle')}${text('测试中','Testing')}`;
    applyIcons();
  }
  renderPage();
  try {
    const result=await apiFetch('/api/v1/settings/model/test',{method:'POST',body:JSON.stringify(configuration)});
    state.modelTestResult=result;
    monitorModelGatewaySync(result.gatewaySyncState);
    applyModelTestResultToState(result);
    const resultMessage = result.message || text('模型验证完成', 'Model validation completed');
    const title = result.defaultModelError
      ? text('测试通过，但自动设为默认失败', 'Test passed, but setting the default failed')
      : result.defaultModelSet
        ? text('模型测试通过并已设为默认', 'Model test passed and is now the default')
        : result.ok ? text('模型真实调用通过', 'Real model call passed') : text('模型真实调用未通过', 'Real model call failed');
    const message = result.defaultModelError
      ? (state.lang === 'en' ? `Test passed, but the default model was not changed: ${result.defaultModelError}` : `测试已通过，但默认模型未能更新：${result.defaultModelError}`)
      : result.defaultModelSet
        ? text('这是首个已保存且测试通过的模型，已自动设为默认模型。', 'This is the first saved model to pass testing, so it was set as the default.')
        : state.lang === 'en' ? shortModelTestMessage(resultMessage) : resultMessage;
    toast(title, message, result.defaultModelError ? 'warning' : result.ok ? 'success' : 'warning');
    return result;
  } catch(error) {
    state.modelTestResult={ok:false,message:error.message,testedAt:new Date().toISOString(),durationMs:0,model:configuration.model||state.openClawModels?.resolvedDefault||state.openClawModels?.defaultModel||''};
    applyModelTestResultToState(state.modelTestResult);
    toast(text('模型验证请求失败', 'Model validation request failed'),error.message,'warning');
    return null;
  } finally {
    state.modelTestLoading=false;
    state.testingModelKey='';
    await Promise.all([
      loadOpenClawModels(true),
      loadOpenClawStatus(true).catch(() => null),
      loadSystemHealth(true).catch(() => null),
    ]);
    applyModelTestResultToState(state.modelTestResult);
    if (triggerButton?.isConnected) {
      triggerButton.disabled = false;
      triggerButton.innerHTML = `${icon('play')}${text('测试','Test')}`;
      applyIcons();
    }
    if(isSettingsPage('model')){
      if (document.getElementById('modalBackdrop') && !document.getElementById('modalBackdrop').hidden) refreshModelConfigurationModal();
      else renderPage();
    }
  }
}

function renderAgentManagerBody() {
  const rows = businessOpenClawAgents();
  if (state.openClawAgentsLoading && !rows.length) return `<div class="empty-state compact-empty">${icon('loader-circle')}<div><h3>正在读取 OpenClaw Agent</h3><p>请稍候。</p></div></div>`;
  return `<div class="manager-summary"><span>${icon('check-circle-2')} 已注册 <strong>${rows.length}</strong> / 24 个 A100 Private AI Assistant 业务 Agent</span><span>数据来源：OpenClaw agents list</span></div><div class="data-wrap"><table class="data-table agent-manager-table"><thead><tr><th>业务智能体</th><th>Agent ID</th><th>模型</th><th>状态</th></tr></thead><tbody>${rows.map(agent=>`<tr><td><span class="agent-manager-name"><span class="agent-emoji" aria-hidden="true">${escapeHTML(agent.identityEmoji || '🤖')}</span><strong>${escapeHTML(agent.identityName || agent.name || agent.id)}</strong></span></td><td>${escapeHTML(agent.id)}</td><td>${escapeHTML(agent.model)}</td><td>${badge('Active')}</td></tr>`).join('') || `<tr><td colspan="4"><div class="empty-state"><p>未读取到 A100 Private AI Assistant 业务 Agent。</p></div></td></tr>`}</tbody></table></div>`;
}

async function openAgentManager() {
  openModal({title:'智能体管理',eyebrow:'OpenClaw / 真实 Agent',wide:true,body:renderAgentManagerBody(),footer:`<button class="button" data-action="close-modal">关闭</button><button class="button primary" data-action="sync-openclaw-agents">${icon('refresh-cw')}按 A100 Private AI Assistant 清单同步</button>`});
  if (!state.openClawAgents) {
    await loadOpenClawAgents();
    if (!document.getElementById('modalBackdrop').hidden) {
      document.getElementById('modalBody').innerHTML = renderAgentManagerBody();
      applyIcons();
    }
  }
}

async function syncOpenClawAgents(button) {
  button.disabled = true;
  button.innerHTML = `${icon('loader-circle')}同步中`;
  applyIcons();
  try {
    const data = await apiFetch('/api/v1/openclaw/agents/sync', { method: 'POST' });
    state.openClawAgents = data.agents || [];
    document.getElementById('modalBody').innerHTML = renderAgentManagerBody();
    button.disabled = false;
    button.innerHTML = `${icon('refresh-cw')}按 A100 Private AI Assistant 清单同步`;
    applyIcons();
    toast('Agent 同步完成', `OpenClaw 当前共 ${data.count} 个业务 Agent，系统 Agent 已隐藏。`);
  } catch (error) {
    button.disabled = false;
    button.innerHTML = `${icon('refresh-cw')}重新同步`;
    applyIcons();
    toast('Agent 同步失败', error.message, 'warning');
  }
}

function schedulerAgentCatalog() {
  const knownNames = {
    'sta100-coordinator': 'A100 Private AI Assistant 统一协调 Agent',
    'sta100-knowledge': 'A100 Private AI Assistant 本地知识库 Agent',
    'sta100-recommend-curator': 'A100 Private AI Assistant 推荐整理 Agent',
    'sta100-news-curator': 'A100 Private AI Assistant 行业新闻 Agent',
    'market-analyzer': '市场分析 Agent',
  };
  const agents = businessOpenClawAgents().map(agent => ({
    id: agent.id,
    name: agent.identityName || agent.name || knownNames[agent.id] || agent.id,
  }));
  Object.entries(knownNames).forEach(([id, name]) => {
    if (!agents.some(agent => agent.id === id)) agents.push({ id, name });
  });
  return agents;
}

function schedulerAgentLabel(agentID) {
  const id = String(agentID || '').trim();
  if (!id) return '未指定 Agent';
  const agent = schedulerAgentCatalog().find(item => item.id === id);
  return agent ? `${agent.name}（${agent.id}）` : id;
}

function schedulerAgentSelect(selected) {
  const options = schedulerAgentCatalog().map(agent => `<option value="${escapeAttr(agent.id)}" ${agent.id === selected ? 'selected' : ''}>${escapeHTML(agent.name)}（${escapeHTML(agent.id)}）</option>`).join('');
  return `<div class="form-field"><label>执行 Agent <span class="required">*</span></label><select class="select" id="jobAgent">${options}</select><small>显示名称和 OpenClaw Agent ID，保存时写入 ID。</small></div>`;
}

function schedulerReadonlyField(label, value, id, full = false, note = '') {
  return `<div class="form-field ${full ? 'full' : ''}"><label for="${escapeAttr(id)}">${label}</label><input class="input" id="${escapeAttr(id)}" value="${escapeAttr(value)}" readonly>${note ? `<small>${escapeHTML(note)}</small>` : ''}</div>`;
}

function schedulerReadonlyPrompt(value) {
  return `<div class="form-field full"><label for="jobPrompt">执行 Prompt <span class="required">*</span></label><textarea class="textarea scheduler-readonly-prompt" id="jobPrompt" maxlength="8000" rows="5" readonly>${escapeHTML(value || '')}</textarea><small>内置任务的 Prompt 由系统固定；每日推荐和行业新闻请在概览页/行业新闻页的设置中修改业务条件。</small></div>`;
}

function schedulerScheduleValueOptions(kind, selected) {
  const every = [
    ['1h','每 1 小时'],['2h','每 2 小时'],['3h','每 3 小时'],['6h','每 6 小时'],['8h','每 8 小时'],['12h','每 12 小时'],['24h','每 24 小时'],
  ];
  const cron = [
    ['0 8 * * *','每天 08:00'],['0 9 * * *','每天 09:00'],['0 9 * * 1','每周一 09:00'],['0 8 1 * *','每月 1 日 08:00'],
  ];
  const at = [['+10m','10 分钟后执行一次'],['+1h','1 小时后执行一次'],['+24h','24 小时后执行一次']];
  const options = kind === 'every' ? every : kind === 'at' ? at : cron;
  const hasSelected = selected && options.some(([value])=>value===selected);
  return `${hasSelected?'':selected?`<option value="${escapeAttr(selected)}" selected>${escapeHTML(selected)}</option>`:''}${options.map(([value,label])=>`<option value="${escapeAttr(value)}" ${value===selected?'selected':''}>${escapeHTML(label)} · ${escapeHTML(value)}</option>`).join('')}`;
}

function schedulerScheduleValueField(kind, selected) {
  return `<div class="form-field"><label for="jobScheduleValue">调度值 <span class="required">*</span></label><select class="select" id="jobScheduleValue">${schedulerScheduleValueOptions(kind, selected)}</select><small>请选择固定周期，避免 Cron 格式手输错误。</small></div>`;
}

function schedulerForm(id='') {
  const job=scheduledJobs.find(item=>item.id===id)||{};
  state.formContext={type:'job',id:job.id||''};
  const builtIn = Boolean(job.id && job.builtIn);
  const scheduleKind = job.scheduleKind || (job.scheduleValue ? 'cron' : 'cron');
  const scheduleValue = job.scheduleValue || job.schedule || '0 8 * * *';
  const identityFields = builtIn
    ? `${schedulerReadonlyField('任务名称', job.name || '', 'jobName', true, '内置任务名称由系统固定。')}${schedulerReadonlyField('执行 Agent', schedulerAgentLabel(job.agentId), 'jobAgent', false, '内置任务 Agent 由系统固定。')}${schedulerReadonlyPrompt(job.prompt)}`
    : `${inputField('任务名称',job.name||'',true,true,'text','jobName')}${schedulerAgentSelect(job.agentId||'sta100-coordinator')}<div class="form-field full"><label for="jobPrompt">执行 Prompt <span class="required">*</span></label><textarea class="textarea" id="jobPrompt" maxlength="8000" rows="5" placeholder="描述任务每次实际需要执行的内容">${escapeHTML(job.prompt||'')}</textarea><small>该 Prompt 会原样作为 OpenClaw Agent Cron 的执行消息。</small></div>`;
  const builtInNote = builtIn ? `<div class="model-warning full"><span>${icon('lock-keyhole')} 这是内置定时任务。名称、执行 Agent 和 Prompt 仅供查看；每日推荐和行业新闻的关注条件、来源、数量和频率请通过对应页面设置修改。</span></div>` : '';
  openModal({title:job.id?'编辑定时任务':'新增定时任务',eyebrow:'设置 / 定时任务',body:`<div class="form-grid">${identityFields}${selectField('任务类型',['recommendations','weekly_report','news','index','custom'],true,'jobKind',job.kind||'custom')}${selectField('调度类型',['every','cron','at'],false,'jobScheduleKind',scheduleKind)}${schedulerScheduleValueField(scheduleKind,scheduleValue)}${inputField('时区（Cron 可选）',job.timezone||'',false,false,'text','jobTimezone')}${inputField('任务说明',job.description||'',true,true,'text','jobDescription')}${builtInNote}<div class="form-field full"><label style="display:flex;align-items:center;gap:8px"><input id="jobEnabled" type="checkbox" ${job.id?!job.enabled?'':'checked':'checked'}> 启用任务</label></div>${job.id&&!job.builtIn?`<div class="form-field full"><button type="button" class="button danger" data-action="delete-schedule" data-id="${escapeAttr(job.id)}">${icon('trash-2')}删除自定义任务</button></div>`:''}</div>`,footer:formFooter('保存任务','save-schedule')});
  document.getElementById('jobScheduleKind')?.addEventListener('change', e => {
    const wrapper = document.getElementById('jobScheduleValue')?.closest('.form-field');
    if (wrapper) wrapper.outerHTML = schedulerScheduleValueField(e.target.value, '');
  });
}

async function saveSchedule() {
  const existing=scheduledJobs.find(item=>item.id===state.formContext?.id);
  const scheduleKind=formText('jobScheduleKind');
  const scheduleValue=formText('jobScheduleValue');
  const payload={...(existing||{}),name:formText('jobName'),kind:formText('jobKind'),schedule:scheduleValue,scheduleKind,scheduleValue,timezone:formText('jobTimezone'),description:formText('jobDescription'),agentId:formText('jobAgent'),prompt:formText('jobPrompt'),enabled:Boolean(document.getElementById('jobEnabled')?.checked),status:existing?.status||'unsynced'};
  if(!payload.name||!payload.kind||!payload.scheduleKind||!payload.scheduleValue||!payload.prompt){toast('保存失败','任务名称、类型、调度值和执行 Prompt 不能为空。','warning');return;}
  try {const record=await apiFetch(existing?'/api/v1/jobs':'/api/v1/jobs',{method:existing?'PATCH':'POST',body:JSON.stringify(payload)});upsertRecord(scheduledJobs,record);closeModal();renderPage();toast(existing?'任务已更新':'任务已创建',record.syncMessage||record.name,record.syncStatus==='synced'?'success':'warning');}
  catch(error){toast('任务保存失败',error.message,'warning');}
}

async function deleteSchedule(id) {
  const job=scheduledJobs.find(item=>item.id===id);if(!job||!window.confirm(`确定删除任务“${job.name}”吗？`))return;
  try {await apiFetch(`/api/v1/jobs/${encodeURIComponent(id)}`,{method:'DELETE'});removeRecord(scheduledJobs,id);closeModal();renderPage();toast('任务已删除',job.name);}
  catch(error){toast('任务删除失败',error.message,'warning');}
}

async function toggleSchedule(id, enabled) {
  if (isScheduleActionLoading(id)) return;
  setScheduleActionLoading(id, 'toggle');
  try {
    const record = await apiFetch(`/api/v1/jobs/${encodeURIComponent(id)}/${enabled?'enable':'disable'}`, {method:'POST', body:'{}'});
    upsertRecord(scheduledJobs, record);
    renderPage();
    toast(enabled?'任务已开启':'任务已关闭', record.syncMessage || record.name, 'success');
  } catch (error) {
    toast(enabled?'任务开启失败':'任务关闭失败', error.message, 'warning');
  } finally {
    clearScheduleActionLoading(id, 'toggle');
  }
}

async function runSchedule(id) {
  const job = scheduledJobs.find(item=>item.id===id);
  if (!job) return;
  if (isScheduleActionLoading(id)) return;
  setScheduleActionLoading(id, 'run');
  try {
    const result = await apiFetch(`/api/v1/jobs/${encodeURIComponent(id)}/run`, {method:'POST', body:'{}'});
    if (result.job) upsertRecord(scheduledJobs, result.job);
    renderPage();
    toast('任务已提交执行', result.run?.message || '请稍后查看运行记录。', 'success');
  } catch (error) {
    toast('任务执行失败', error.message, 'warning');
  } finally {
    clearScheduleActionLoading(id, 'run');
  }
}

async function showScheduleRuns(id) {
  const job = scheduledJobs.find(item=>item.id===id);
  if (!job) return;
  openModal({title:`${job.name} · 运行记录`,eyebrow:'设置 / OpenClaw Cron',body:`<div class="empty-state">${icon('loader-circle')}<div><h3>正在读取运行记录</h3><p>数据来自 OpenClaw Cron。</p></div></div>`,footer:`<button class="button" data-action="close-modal">关闭</button>`});
  try {
    const result = await apiFetch(`/api/v1/jobs/${encodeURIComponent(id)}/runs`);
    const entries = result.entries || [];
    document.getElementById('modalBody').innerHTML = entries.length ? `<div class="scheduler-run-list">${entries.map(run=>`<div class="scheduler-run-item"><div><strong>${escapeHTML(run.statusLabel||run.status||'状态待确认')}</strong><span>${escapeHTML(formatLocalizedDateTime(run.runAtMs)||'未记录时间')}</span></div><p>${escapeHTML(run.message||'无摘要')}</p><small>${run.durationMs?`耗时 ${escapeHTML(formatDurationMs(run.durationMs))} · `:''}${escapeHTML(run.deliveryStatus||'未请求推送')}</small></div>`).join('')}</div>` : `<div class="empty-state"><p>该任务还没有运行记录。</p></div>`;
    applyIcons();
  } catch (error) {
    document.getElementById('modalBody').innerHTML = `<div class="model-warning error">${icon('triangle-alert')} ${escapeHTML(error.message)}</div>`;
    applyIcons();
  }
}

async function generateWeeklyReport() {
  openModal({title:'正在生成智能体周报',eyebrow:'全部智能体 / 最近 7 天',body:`<div class="empty-state">${icon('loader-circle')}<div><h3>正在汇总本机记录</h3><p>读取 Agent 会话和业务审计日志。</p></div></div>`});
  try {const result=await apiFetch('/api/v1/agents/weekly-report',{method:'POST',body:'{}'});document.getElementById('modalBody').innerHTML=`<div class="model-warning"><span>${icon('info')} ${escapeHTML(result.todo||'')}</span></div><pre style="white-space:pre-wrap;line-height:1.7;margin-top:14px">${escapeHTML(result.markdown)}</pre>`;document.getElementById('modalFooter').innerHTML=`<button class="button" data-action="close-modal">关闭</button><button class="button primary" data-action="download-weekly-report">${icon('download')}下载 Markdown</button>`;state.lastWeeklyReport=result;applyIcons();}
  catch(error){closeModal();toast('周报生成失败',error.message,'warning');}
}

function toast(title, message, type='success') {
  // Toasts are created outside the page tree, so applyEnglishUI cannot
  // translate legacy literal messages after they are inserted. Route both
  // title and message through the same compatibility dictionary used by the
  // rest of the interface.
  if (state.lang === 'en') {
    title = localizeEnglishValue(title);
    message = localizeEnglishValue(message);
  }
  const node=document.createElement('div');
  node.className=`toast ${type}`;
  node.innerHTML=`${icon(type==='warning'?'triangle-alert':'circle-check')}<div><strong>${title}</strong><span>${message}</span></div>`;
  document.getElementById('toastRegion').appendChild(node);
  applyIcons();
  setTimeout(()=>node.remove(),7000);
}

async function copySupportContact(value, label) {
  const content = String(value || '').trim();
  if (!content) return;
  try {
    if (navigator.clipboard?.writeText) {
      await navigator.clipboard.writeText(content);
    } else {
      const field = document.createElement('textarea');
      field.value = content;
      field.setAttribute('readonly', '');
      field.style.position = 'fixed';
      field.style.opacity = '0';
      document.body.appendChild(field);
      field.select();
      if (!document.execCommand('copy')) throw new Error('copy command was rejected');
      field.remove();
    }
    toast(text('已复制', 'Copied'), `${label || text('联系信息', 'Contact information')}: ${content}`, 'success');
  } catch (error) {
    toast(text('复制失败', 'Copy failed'), error.message || text('浏览器未允许复制到剪贴板。', 'The browser did not allow clipboard access.'), 'warning');
  }
}

async function restartOpenClaw() {
  if (state.openClawRestart?.phase === 'restarting') return;
	const sharedOperation = state.openClawOperationState?.operation;
	if (sharedOperation) {
		monitorOpenClawOperationState();
		if (sharedOperation.kind === 'gateway-restart') {
			renderPage();
			return;
		}
		toast(text('OpenClaw 正在处理操作', 'OpenClaw operation in progress'), text('已有 OpenClaw 操作正在处理，请等待完成后再重启。', 'An OpenClaw operation is in progress. Wait for it to finish before restarting.'), 'warning');
		return;
	}
  if (!window.confirm(text('确定要重启 OpenClaw 吗？', 'Restart OpenClaw?'))) return;
  state.openClawRestart = {
    phase: 'restarting',
    message: text('正在重启 OpenClaw，请等待网关恢复。', 'Restarting OpenClaw. Waiting for the gateway to recover.'),
  };
	monitorOpenClawOperationState();
	void loadOpenClawOperationState(true);
  renderPage();
  try {
    await apiFetch('/api/v1/openclaw/restart', { method: 'POST' });
		await Promise.all([loadOpenClawStatus(true), loadOpenClawOperationState(true), loadSystemHealth(true)]);
    state.openClawRestart = {
      phase: 'completed',
      message: text('重启完成，OpenClaw 网关已恢复。', 'Restart completed. The OpenClaw gateway recovered.'),
    };
    renderPage();
    toast(text('OpenClaw 重启完成', 'OpenClaw restart completed'), text('网关已恢复，可以继续使用。', 'The gateway recovered and is ready to use.'), 'success');
    // Keep the completion result visible briefly, then restore the normal
    // page state from a fresh Gateway and health probe.
    setTimeout(() => {
      if (state.openClawRestart?.phase !== 'completed') return;
      state.openClawRestart = { phase: 'idle', message: '' };
      Promise.all([loadOpenClawStatus(true), loadSystemHealth(true)]).finally(() => renderPage());
    }, 3000);
  } catch (error) {
    state.openClawRestart = {
      phase: 'failed',
      message: `${text('重启失败：', 'Restart failed: ')}${error.message || text('未知错误', 'Unknown error')}`,
    };
    renderPage();
    toast(text('OpenClaw 重启失败', 'OpenClaw restart failed'), error.message, 'warning');
  }
}

async function restoreOpenClawConfiguration() {
  if (state.openClawRestoreLoading) return;
  const accepted = window.confirm(text(
    '确定还原 OpenClaw 吗？将永久清除其模型、通道、会话、认证、记忆和运行状态，不使用旧配置。程序异常时使用随包代码修复；A100 邮箱账户和应用数据保留。聊天和通道连接会中断，完成后需重新配置模型及绑定通道。安装到系统目录时可能需要管理员授权。',
    'Restore OpenClaw? Its models, channels, sessions, credentials, memories, and runtime state will be permanently cleared, without reusing old configuration. Damaged runtime files are repaired from the package. A100 mailbox accounts and application data remain. Chat and channel connections will be interrupted; configure models and link channels again afterwards. A system installation may require administrator authorization.'
  ));
  if (!accepted) return;
  state.openClawRestoreLoading = true;
  state.openClawRestart = { phase: 'restarting', message: text('正在还原 OpenClaw，请等待；ARM 设备可能需要更长时间。', 'Restoring OpenClaw. Please wait; ARM devices may need more time.') };
  renderPage();
  monitorOpenClawOperationState();
  try {
    await apiFetch('/api/v1/openclaw/restore-initial', { method: 'POST', body: '{}' });
    state.openClawRestart = { phase: 'idle', message: '' };
    state.memoryPluginStatus = null;
    state.openClawModels = null;
    state.openClawChannels = null;
    state.openClawAgents = null;
    state.openClawMemory = null;
    state.openClawSkills = null;
    state.agentChats = {};
    state.agentChatHistoryLoaded = {};
    state.agentChatAtBottom = {};
    state.agentModelSelections = {};
    state.modelSyncMonitorToken++;
    state.modelConfigured = false;
    await loadOpenClawStatus(true);
    await loadOpenClawOperationState();
    await Promise.all([loadOpenClawModels(true), loadMemoryPluginStatus(true)]);
    toast(text('OpenClaw 已还原', 'OpenClaw restored'), text('已使用全新状态启动，请重新配置模型和绑定通道。', 'Started with fresh state. Configure models and link channels again.'), 'success');
  } catch (error) {
    state.openClawRestart = { phase: 'failed', message: error.message };
    toast(text('还原失败', 'Restore failed'), error.message, 'warning');
  } finally {
    state.openClawRestoreLoading = false;
    if (state.page === 'settings') renderPage();
  }
}

async function toggleMemoryPlugin(enabled) {
  if (state.memoryPluginLoading) return;
  state.memoryPluginLoading = true;
  renderPage();
  try {
    state.memoryPluginStatus = await apiFetch('/api/v1/openclaw/memory-core', { method: 'POST', body: JSON.stringify({ enabled }) });
    toast(text('OpenClaw 记忆已更新', 'OpenClaw memory updated'), enabled ? text('记忆已启用。', 'Memory enabled.') : text('记忆已停用。', 'Memory disabled.'), 'success');
  } catch (error) {
    toast(text('记忆插件更新失败', 'Memory plugin update failed'), error.message, 'warning');
    state.memoryPluginLoading = false;
    await loadMemoryPluginStatus(true);
  } finally {
    state.memoryPluginLoading = false;
    if (state.page === 'settings') renderPage();
  }
}

function openCommand(query='') {
  document.getElementById('commandBackdrop').hidden=false;
  const input=document.getElementById('commandInput');
  input.value=query;
  renderCommandResults(query);
  setTimeout(()=>input.focus(),0);
}
function closeCommand(){document.getElementById('commandBackdrop').hidden=true;}
async function renderCommandResults(query='') {
  const target=document.getElementById('commandResults');if(!target)return;
  const trimmed=String(query||'').trim();
  if(!trimmed){target.innerHTML=`<div class="command-empty">输入客户、订单、产品或文件关键字</div>`;return;}
  const sequence=++state.commandSearchSeq;
  target.innerHTML=`<div class="command-empty">正在搜索本地业务数据库...</div>`;
  try {
    const data=await apiFetch(`/api/v1/search?q=${encodeURIComponent(trimmed)}`);
    if(sequence!==state.commandSearchSeq)return;
    const iconFor={客户:'building-2',订单:'package-check',产品:'boxes',文件:'file'};
    target.innerHTML=`<div class="command-results">${data.items.length?data.items.map(entry=>`<button class="command-result" data-command-page="${escapeAttr(entry.page)}"><span class="result-icon">${icon(iconFor[entry.type]||'search')}</span><div><strong>${escapeHTML(entry.label)}</strong><small>${escapeHTML(entry.type)} · ${escapeHTML(entry.sub)}</small></div>${icon('arrow-right')}</button>`).join(''):`<div class="command-empty">未找到匹配结果</div>`}</div>`;
    applyIcons();
  } catch(error) {
    if(sequence===state.commandSearchSeq)target.innerHTML=`<div class="command-empty">${escapeHTML(error.message)}</div>`;
  }
}

document.addEventListener('input', e => {
  const quoteLine=e.target.closest('[data-quote-line-field]');
  if(quoteLine){
    const line=state.quoteDraftLines[Number(quoteLine.dataset.index)]; if(!line)return;
    line[quoteLine.dataset.quoteLineField]=quoteLine.dataset.quoteLineField==='productId'?quoteLine.value:Number(quoteLine.value);
    const subtotal=document.querySelector(`[data-quote-line-subtotal="${quoteLine.dataset.index}"]`); if(subtotal)subtotal.textContent=formatMoney(lineSubtotal(line,true));
    refreshQuoteDraftTotals();
    return;
  }
  const orderLine=e.target.closest('[data-order-line-field]');
  if(orderLine){
    const line=state.orderDraftLines[Number(orderLine.dataset.index)]; if(!line)return;
    line[orderLine.dataset.orderLineField]=orderLine.dataset.orderLineField==='productId'?orderLine.value:Number(orderLine.value);
    const subtotal=document.querySelector(`[data-order-line-subtotal="${orderLine.dataset.index}"]`); if(subtotal)subtotal.textContent=formatMoney(lineSubtotal(line));
    const total=document.getElementById('orderDraftTotal'); if(total)total.textContent=formatMoney(orderDraftTotal());
    return;
  }
  if(e.target.id==='quoteFreight'||e.target.id==='quoteTax'||e.target.id==='quoteCurrency'){refreshQuoteDraftTotals();return;}
  const input=e.target.closest('[data-relation-input]');
  if(!input)return;
  const target=input.dataset.relationInput;
  const items=target==='quoteCustomer'||target==='orderCustomer' ? customers.filter(c=>!c.archived).map(c=>c.name) : target==='orderQuote' ? quotes.map(q=>`${q.id} · ${q.customer}`) : orders.map(o=>`${o.id} · ${o.customer}`);
  const options=document.getElementById(`${target}Options`);
  if(options){
    options.hidden = false;
    options.innerHTML=relationOptions(target,items,input.value);
  }
});

document.addEventListener('focusin', e => {
  const input = e.target.closest('[data-relation-input]');
  if (!input) return;
  const target = input.dataset.relationInput;
  const items = target==='quoteCustomer'||target==='orderCustomer'
    ? customers.filter(c=>!c.archived).map(c=>c.name)
    : target==='orderQuote'
      ? quotes.map(q=>`${q.id} · ${q.customer}`)
      : orders.map(o=>`${o.id} · ${o.customer}`);
  const options = document.getElementById(`${target}Options`);
  if (options) {
    options.hidden = false;
    options.innerHTML = relationOptions(target, items, '__all__');
  }
});

document.addEventListener('change', e => {
  if (e.target.matches('[data-lang-select]')) {
    state.lang = e.target.value === 'zh' ? 'zh' : 'en';
    localStorage.setItem('a100-lang', state.lang);
    applyTranslations();
    renderPage();
    return;
  }
  if(e.target.id==='modelProviderSelect'){updateModelFamilySelection();return;}
  if(e.target.id==='modelFamilySelect'){updateModelFamilySelection();return;}
  if(e.target.id==='modelVersionSelect'){updateModelSelection();return;}
  if(e.target.id==='customerCountryForm'){refreshCustomerCityOptions(e.target.value);return;}
  if(e.target.id==='channelAccount' && telegramAccountModalActive() && state.modalContext.telegramAccountMode==='existing'){
    syncTelegramPairingAccounts(e.target.value);
    startTelegramPairingPoll(e.target.value);
    return;
  }
  if(e.target.id==='telegramPairingAccount' && telegramAccountModalActive()){
    startTelegramPairingPoll(e.target.value);
    return;
  }
  const mediaCategoryFilter=e.target.closest('[data-news-media-category-filter]');
  if(mediaCategoryFilter){
    const selected=[...document.querySelectorAll('[data-news-media-category-filter]:checked')].map(item=>item.dataset.newsMediaCategoryFilter);
    state.newsMediaFilterCategories=selected.length?selected:newsMediaCategories().map(item=>item.key);
    openNewsSettings();
    return;
  }
  const mediaSource=e.target.closest('[data-news-media-id]');
  if(mediaSource){
    const id=mediaSource.dataset.newsMediaId;
    state.newsMediaIDs=state.newsMediaIDs||[];
    if(mediaSource.checked&&!state.newsMediaIDs.includes(id))state.newsMediaIDs=[...state.newsMediaIDs,id];
    if(!mediaSource.checked)state.newsMediaIDs=state.newsMediaIDs.filter(item=>item!==id);
    openNewsSettings();
    return;
  }
  const quoteProduct=e.target.closest('[data-quote-line-field="productId"]');
  if(quoteProduct){const line=state.quoteDraftLines[Number(quoteProduct.dataset.index)];const product=productByID(quoteProduct.value);Object.assign(line,{productId:product.id,unitPrice:moneyNumber(product.price)});renderQuoteDraftLines();return;}
  const orderProduct=e.target.closest('[data-order-line-field="productId"]');
  if(orderProduct){const line=state.orderDraftLines[Number(orderProduct.dataset.index)];const product=productByID(orderProduct.value);Object.assign(line,{productId:product.id,unitPrice:moneyNumber(product.price)});renderOrderDraftLines();return;}
  if(e.target.id==='orderSource'&&e.target.value==='手动创建'){const quote=document.getElementById('orderQuote');if(quote){quote.value='';document.getElementById('orderQuoteOptions').innerHTML='';}}
});

document.addEventListener('click', e => {
  const pageTarget=e.target.closest('[data-page]');
  if(pageTarget && (pageTarget.classList.contains('nav-item') || pageTarget.closest('.main-nav') || pageTarget.matches('[data-command-page]'))){setPage(pageTarget.dataset.page);return;}
  if(!e.target.closest('.relation-picker')) document.querySelectorAll('.relation-options').forEach(options => { options.hidden = true; options.innerHTML = ''; });
  const lang=e.target.closest('[data-lang]');
  if(lang){state.lang=lang.dataset.lang;localStorage.setItem('a100-lang',state.lang);document.documentElement.lang=state.lang==='en'?'en':'zh-CN';document.querySelectorAll('[data-lang]').forEach(x=>x.classList.toggle('active',x===lang));applyTranslations();renderPage();toast(state.lang==='zh'?'语言已切换':'Language switched',state.lang==='zh'?'当前界面为中文。':'Interface is now English.');return;}
  const cat=e.target.closest('[data-agent-category]'); if(cat){state.agentCategory=cat.dataset.agentCategory;renderPage();return;}
  const documentType=e.target.closest('[data-document-type]'); if(documentType){state.documentType=documentType.dataset.documentType;renderPage();return;}
  const qv=e.target.closest('[data-quote-view]'); if(qv){state.quoteView=qv.dataset.quoteView;renderPage();return;}
  const pv=e.target.closest('[data-product-view]'); if(pv){state.productView=pv.dataset.productView;renderPage();return;}
  const customerTab=e.target.closest('[data-customer-tab]'); if(customerTab){customerDetail(customerTab.dataset.customerId,customerTab.dataset.customerTab);return;}
  const leadTab=e.target.closest('[data-lead-tab]'); if(leadTab){leadDetail(leadTab.dataset.leadId,leadTab.dataset.leadTab);return;}
  const supplierTab=e.target.closest('[data-supplier-tab]'); if(supplierTab){supplierDetail(supplierTab.dataset.supplierId,supplierTab.dataset.supplierTab);return;}
  const st=e.target.closest('[data-settings-tab]'); if(st){state.settingsTab=st.dataset.settingsTab;renderPage();loadPageOpenClawData();return;}
  const cmd=e.target.closest('[data-command-page]'); if(cmd){closeCommand();setPage(cmd.dataset.commandPage);return;}
  const el=e.target.closest('[data-action]');
  if(!el)return;
  const action=el.dataset.action;
  const actions={
    'open-openclaw':()=>void openOpenClawDashboard(),
    'toggle-theme':toggleTheme,
    'close-modal':requestCloseModal,'close-drawer':closeDrawer,
    'open-sidebar':()=>document.getElementById('sidebar').classList.add('open'),
    'close-sidebar':()=>document.getElementById('sidebar').classList.remove('open'),
    'sort-table':()=>toggleTableSort(el.dataset.module,el.dataset.field),
    'refresh':()=>refreshBusinessData(),'pagination-current':()=>toast('当前已是第 1 页','当前数据量只有一页。'),
    'notifications':openNotifications,
    'token-usage':openTokenUsage,
    'refresh-token-usage':async()=>{await loadTokenUsage();openTokenUsage();},
    'clear-token-usage':()=>void clearTokenUsage(),
    'lock':logoutUser,
    'metric-detail':()=>showMetric(el.dataset.key),
    'toggle-recommendations':()=>{state.recExpanded=!state.recExpanded;renderPage();},
    'open-overview-recommendations':()=>{state.recExpanded=true;renderPage();setTimeout(()=>document.querySelector('.recommendation-list')?.scrollIntoView({behavior:'smooth', block:'start'}),0);},
    'open-overview-news':()=>setPage('news'),
    'recommend-detail':()=>recommendationDetail(el.dataset.id),'recommend-source-link':()=>openRecommendationSource(el.dataset.id),
    'recommend-settings':openRecommendationSettings,
    'refresh-recommendations':()=>refreshRecommendations(),
    'oem-preset':()=>{state.oemQuery=el.dataset.value;const input=document.getElementById('oemQuery');if(input)input.value=state.oemQuery;renderPage();},
    'oem-category':()=>{state.oemCategory=el.dataset.value||'全部';renderPage();},
    'oem-run':()=>void runOEMMatch(),
    'oem-export':oemExport,
    'unified-customer-search':()=>void runUnifiedCustomerSearch(),
    'unified-customer-detail':()=>unifiedCustomerDetail(el.dataset.name),
    'local-discovery-search':()=>void runLocalDiscovery(),
    'save-discovery-settings':()=>void saveDiscoverySettings(),
    'local-lead-detail':()=>localLeadDetail(el.dataset.name),'add-to-leads':()=>addDiscoveryLeadToLeads(el.dataset.name),'add-all-discovery-leads':()=>void addAllDiscoveryLeadsToLeads(),
    'agent-chat':()=>showAgentChat(Number(el.dataset.agent),el.dataset.prompt||''),
    'confirm-agent-answer':()=>void confirmAgentAnswer(Number(el.dataset.agent),Number(el.dataset.messageIndex)),
    'weekly-report':()=>void generateWeeklyReport(),
    'download-weekly-report':()=>state.lastWeeklyReport&&downloadText(`STA100-Agent-Weekly-${new Date().toISOString().slice(0,10)}.md`,state.lastWeeklyReport.markdown),
    'agent-manage':openAgentManager,
    'sync-openclaw-agents':()=>syncOpenClawAgents(el),
    'new-customer':()=>newCustomerForm(), 'edit-customer':()=>newCustomerForm(customers.find(c=>c.id===el.dataset.id)), 'customer-detail':()=>void customerDetail(el.dataset.id), 'delete-customer':()=>deleteCustomer(el.dataset.id), 'customer-more':()=>void customerDetail(el.dataset.id,'activity'), 'customer-to-lead':()=>customerToLead(el.dataset.id),
    'customer-communications':()=>{closeModal();void customerDetail(el.dataset.id,'activity');},'new-customer-communication':()=>customerCommunicationForm(el.dataset.id),'save-customer-communication':()=>void saveCustomerCommunication(el.dataset.id),'cancel-customer-communication':()=>{closeModal();void customerDetail(el.dataset.id,'activity');},
    'export-customers':()=>window.location.assign('/api/v1/accounts/export'),
    'column-settings':openCustomerColumnSettings,'save-customer-columns':saveCustomerColumns,
    'new-lead':()=>newLeadForm(),'edit-lead':()=>newLeadForm(leads.find(l=>l.id===el.dataset.id)),'lead-detail':()=>leadDetail(el.dataset.id),'convert-lead':()=>convertLead(el.dataset.id),'delete-lead':()=>deleteLead(el.dataset.id),'new-lead-communication':()=>leadCommunicationForm(el.dataset.id),'save-lead-communication':()=>void saveLeadCommunication(el.dataset.id),'cancel-lead-communication':()=>{closeModal();void leadDetail(el.dataset.id,'activity');},
    'new-quote':()=>void newQuoteForm(null,el.dataset.customer||''),'quote-detail':()=>quoteDetail(el.dataset.id),'edit-quote':()=>void newQuoteForm(quotes.find(q=>q.id===el.dataset.id)),'delete-quote':()=>void deleteQuote(el.dataset.id),'download-quote':()=>void downloadQuote(el.dataset.id),'convert-order':()=>void convertQuoteToOrder(el.dataset.id),'send-quote-email':()=>openBusinessEmail('quote',el.dataset.id),
    'quote-metric-filter':()=>{state.quoteStatus=el.dataset.status||'all';renderPage();},
    'new-order':()=>newOrderForm(),'edit-order':()=>newOrderForm(orders.find(o=>o.id===el.dataset.id)),'delete-order':()=>deleteOrder(el.dataset.id),'order-detail':()=>orderDetail(el.dataset.id),'download-order':()=>void downloadOrder(el.dataset.id),'send-order-email':()=>openBusinessEmail('order',el.dataset.id),
    'open-smtp-settings':()=>openSMTPSettings(),'save-smtp-settings':()=>void saveSMTPSettings(el),'refresh-email-settings':()=>loadEmailSettings(true),'test-email-settings':()=>void testEmailSettings(el),'send-email-message':()=>void sendEmailMessage(el),'confirm-business-email':()=>void submitBusinessEmail(el.dataset.kind,el.dataset.id,el),
    'refresh-mail-app':()=>Promise.all([loadMailApp(),loadEmailDiagnostics(true)]),'open-mail-agent':()=>openMailAgent(),'manage-mail-accounts':()=>openMailAccountsModal(),'new-mail-account':()=>openMailAccountForm(),'edit-mail-account':()=>void prepareMailAccountChange(el.dataset.id,'edit'),'toggle-mail-secret':()=>toggleSecretVisibility(el,el.dataset.target),'toggle-channel-secret':()=>toggleSecretVisibility(el,el.dataset.target),'save-mail-account':()=>void saveMailAccount(),'test-save-mail-account':()=>void testAndSaveMailAccount(),'save-mail-account-anyway':()=>void saveMailAccountAnyway(),'test-mail-account':()=>void testMailAccount(el.dataset.id,el),'delete-mail-account':()=>void prepareMailAccountChange(el.dataset.id,'delete'),'open-app-detail':()=>{state.applicationDetail=el.dataset.app||'';renderPage();},'back-app-list':()=>{state.applicationDetail='';renderPage();},
    'refresh-mailboxes':()=>loadEmailDiagnostics(true),
    'generate-docs':()=>generateDocs(el.dataset.id),'new-document':()=>generateDocs(''),'edit-document':()=>generateDocs('',documents.find(d=>d.id===el.dataset.id)),'delete-document':()=>deleteDocument(el.dataset.id),'download-document':()=>void downloadDocument(el.dataset.id),'download-document-format':()=>void downloadDocument(el.dataset.id,el.dataset.format),'template-center':()=>void templateCenter(el.dataset.kind),'document-detail':()=>documentDetail(el.dataset.id),
    'clear-document-filters':()=>{state.documentSearch='';state.documentType='all';state.documentStatus='all';renderPage();},
    'upload-template-image':()=>document.getElementById('templateImageInput')?.click(),
    'upload-template-file':()=>document.getElementById('templateFileInput')?.click(),
    'refresh-templates':()=>templateCenter(state.templateKind),
    'new-product':()=>newProductForm(),'edit-product':()=>newProductForm(products.find(p=>p.id===el.dataset.id)),'product-detail':()=>productDetail(el.dataset.id),'delete-product':()=>deleteProduct(el.dataset.id),'save-product':saveProduct,'import-products':productImportModal,'choose-product-import':()=>document.getElementById('productImportInput')?.click(),'toggle-product-sort':()=>{state.productSort=state.productSort==='stockAsc'?'stockDesc':'stockAsc';renderPage();},
    'new-supplier':()=>newSupplierForm(),'edit-supplier':()=>newSupplierForm(suppliers.find(s=>s.id===el.dataset.id)),'supplier-detail':()=>supplierDetail(el.dataset.id),'delete-supplier':()=>deleteSupplier(el.dataset.id),'export-suppliers':()=>window.location.assign('/api/v1/suppliers/export'),'supplier-tab':()=>{supplierDetail(el.dataset.supplierId,el.dataset.supplierTab);},'new-supplier-communication':()=>supplierCommunicationForm(el.dataset.id),'save-supplier-communication':()=>void saveSupplierCommunication(el.dataset.id),'cancel-supplier-communication':()=>{closeModal();void supplierDetail(el.dataset.id,'activity');},
    'upload-file':uploadFileModal,'choose-file':()=>document.getElementById('privateFileInput')?.click(),'upload-private-file':()=>void uploadPrivateFile(),'save-file-metadata':()=>void saveFileMetadata(),'file-preview':()=>filePreview(el.dataset.id),'file-download':()=>fileDownload(el.dataset.id),'file-edit':()=>fileEdit(el.dataset.id),'file-summary':()=>void fileSummary(el.dataset.id),'file-more':()=>openModal({title:'文件更多操作',eyebrow:'数据库 / 文件操作',body:`<div class="filter-row"><button class="button" data-action="file-summary" data-id="${escapeAttr(el.dataset.id)}">${icon('sparkles')}摘要状态</button><button class="button" data-action="file-download" data-id="${escapeAttr(el.dataset.id)}">${icon('download')}下载文件</button><button class="button" data-action="file-reindex" data-id="${escapeAttr(el.dataset.id)}">${icon('refresh-cw')}重新索引</button><button class="button danger" data-action="file-archive" data-id="${escapeAttr(el.dataset.id)}">${icon('trash-2')}删除文件</button></div>`,footer:`<button class="button" data-action="close-modal">关闭</button>`}),'file-archive':()=>void archivePrivateFile(el.dataset.id),'file-reindex':()=>void reindexPrivateFile(el.dataset.id),
    'open-category':()=>{state.fileSearch=el.dataset.category;renderPage();},
    'agent-backup':()=>void backupAgents(),
    'tag-manage':()=>openModal({title:'当前文件标签',eyebrow:'数据库',body:`<div class="filter-row">${[...new Set(files.flatMap(file=>file.tags||[]))].map(v=>`<span class="filter-chip active">${escapeHTML(v)}</span>`).join('')||'<span class="secondary-text">暂无标签</span>'}</div><p class="secondary-text" style="margin-top:14px">标签通过每个文件的“编辑信息”维护，修改后立即保存到本机数据库。</p>`,footer:`<button class="button" data-action="close-modal">关闭</button>`}),
    'news-detail':()=>newsDetail(el.dataset.title),'toggle-news':()=>{state.newsExpanded=!state.newsExpanded;renderPage();},'news-filter':()=>{state.newsCategory=el.dataset.category||'全部';state.newsExpanded=false;renderPage();},
    'news-source-link':()=>openNewsSource(el.dataset.title),'news-todo':()=>void createNewsTodo(el.dataset.title),
    'refresh-news':()=>refreshNews(),
    'news-sources':openNewsSettings,'save-recommendation-settings':()=>void saveRecommendationSettings(),
    'save-news-settings':()=>void saveNewsSettings(),
    'account-settings':openAccountSettings,
    'model-draft-new':startNewModelConfiguration,
    'edit-model-config':()=>editModelConfiguration(el.dataset.model),
    'delete-model-config':()=>void deleteModelConfiguration(el.dataset.model),
    'test-configured-model':()=>void testConfiguredModel(el.dataset.model),
    'cancel-model-edit':closeModal,
    'save-model-config':()=>saveModelConfiguration(el),
    'validate-model-config':()=>void validateCurrentModelConfiguration(el),
    'test-model-config':()=>void testCurrentModelConfiguration(el),
    'select-default-model':()=>void selectDefaultModel(el.dataset.model),
    'save-account-settings':()=>void saveAccountSettings(),
    'toggle-api-key-input':()=>toggleSecretVisibility(el,'modelAPIKey'),
    'refresh-openclaw-models':async()=>{await Promise.all([loadOpenClawModels(true), loadOpenClawStatus(true).catch(()=>null)]);},
    'refresh-openclaw-channels':async()=>{await loadOpenClawChannels(true);},
    'refresh-channel-skill':async()=>{await loadChannelSkillData(true);},
    'new-channel-skill-route':()=>channelSkillRouteForm(),
    'edit-channel-skill-route':()=>channelSkillRouteForm(state.channelSkillRoutes.find(item=>item.id===el.dataset.id)),
    'save-channel-skill-route':()=>void saveChannelSkillRoute(el.dataset.id),
    'toggle-channel-skill-route':()=>void toggleChannelSkillRoute(el.dataset.id,el.dataset.enabled==='true'),
    'delete-channel-skill-route':()=>void deleteChannelSkillRoute(el.dataset.id),
    'refresh-openclaw-system':async()=>{await Promise.all([loadOpenClawStatus(true),loadSystemHealth(true)]);},
    'gateway-open-system':()=>{setPage('system');},
    'restart-openclaw':()=>void restartOpenClaw(),
    'restore-openclaw':()=>void restoreOpenClawConfiguration(),
    'toggle-memory-plugin':()=>void toggleMemoryPlugin(Boolean(el.checked)),
    'copy-support-contact':()=>void copySupportContact(el.dataset.value, el.dataset.label),
    'refresh-channel-qr':()=>{const channel=state.channelQR?.channel||'feishu'; closeModal(); return openChannelBinding(channel,{silent:true,feedback:true});},
    'open-channel-binding':()=>openChannelBinding(el.dataset.channel),
	    'save-channel-binding':()=>void saveChannelBinding(el.dataset.channel),
	    'rebind-whatsapp-account':()=>void rebindWhatsAppAccount(),
	    'start-weixin-rebinding':()=>void saveChannelBinding('openclaw-weixin'),
	    'start-whatsapp-new-binding':()=>void saveChannelBinding('whatsapp'),
	    'save-channel-account':()=>void saveChannelAccount(el.dataset.channel),
	    'start-telegram-new-account':()=>startTelegramNewAccount(),
	    'cancel-telegram-new-account':()=>cancelTelegramNewAccount(),
    'refresh-telegram-pairing':()=>refreshTelegramPairing({silent:true,feedback:true}),
	    'reconnect-telegram':()=>void reconnectTelegram(),
	    'approve-telegram-pairing':()=>void approveTelegramPairing(),
	    'login-channel':()=>void loginChannel(el.dataset.channel),
	    'install-channel':()=>installChannel(el.dataset.channel),
    'confirm-channel-install':()=>{const info=(state.openClawChannels||[]).find(item=>item.id===el.dataset.channel); void executeChannelInstall(el.dataset.channel,info?.installSpec||'',el);},
	    'uninstall-channel':()=>void uninstallChannel(el.dataset.channel),
	    'toggle-channel-enabled':()=>void toggleChannelEnabled(el.dataset.channel),
    'delete-channel-binding':()=>void deleteChannelBinding(el.dataset.channel, el.dataset.account),
    'new-schedule':()=>schedulerForm(),'edit-schedule':()=>schedulerForm(el.dataset.id),'save-schedule':()=>void saveSchedule(),'delete-schedule':()=>void deleteSchedule(el.dataset.id),'toggle-schedule':()=>void toggleSchedule(el.dataset.id,el.dataset.enabled==='true'),'run-schedule':()=>void runSchedule(el.dataset.id),'schedule-runs':()=>void showScheduleRuns(el.dataset.id),'refresh-openclaw-jobs':()=>loadOpenClawJobs(true),'choose-backup':()=>toast('备份目录待部署确认','浏览器不能直接授权后端写入任意外置路径；需确定盒子挂载点和目录白名单。','warning'),
    'offline-upgrade':offlineUpgradeModal,'choose-upgrade-package':()=>document.getElementById('upgradeFileInput')?.click(),'import-upgrade-package':()=>void importOfflineUpgrade(),'cancel-imported-upgrade':()=>void cancelImportedOfflineUpgrade(),'confirm-offline-upgrade':()=>void confirmOfflineUpgrade(),
    'upgrade-history':()=>void showUpgradeHistory(),
    'relation-select':()=>{const input=document.getElementById(el.dataset.target);if(input){input.value=el.dataset.value;const options=document.getElementById(`${el.dataset.target}Options`);if(options){options.innerHTML='';options.hidden=true;}if(el.dataset.target==='orderQuote')syncOrderFromQuote(el.dataset.value);if(el.dataset.target==='quoteCustomer')syncQuoteTemplateCustomerFields(el.dataset.value);}},
    'save-customer':()=>void saveCustomer(),'save-lead':()=>void saveLead(),'save-quote':()=>void saveQuote(),'save-order':()=>void saveOrder(),'save-document':()=>void saveDocument(),'save-supplier':()=>void saveSupplier(),
    'add-quote-line':()=>{const product=products.find(item=>item.status==='Active')||products[0];state.quoteDraftLines.push({productId:product.id,quantity:1,unitPrice:moneyNumber(product.price),discount:0});renderQuoteDraftLines();},
    'remove-quote-line':()=>{if(state.quoteDraftLines.length===1){toast('至少保留一条产品明细','正式报价单需要至少一个产品。','warning');return;}state.quoteDraftLines.splice(Number(el.dataset.index),1);renderQuoteDraftLines();},
    'add-order-line':()=>{const product=products.find(item=>item.status==='Active')||products[0];state.orderDraftLines.push({productId:product.id,quantity:1,unitPrice:moneyNumber(product.price)});renderOrderDraftLines();},
    'remove-order-line':()=>{if(state.orderDraftLines.length===1){toast('至少保留一条产品明细','订单需要至少一个产品。','warning');return;}state.orderDraftLines.splice(Number(el.dataset.index),1);renderOrderDraftLines();},
    'template-default':()=>void templateAction('default',el.dataset.id),'template-edit':()=>void templateAction('edit',el.dataset.id),'template-preview':()=>void templateAction('preview',el.dataset.id),'template-delete':()=>void templateAction('delete',el.dataset.id),'save-template':()=>void saveTemplate(),
    'template-page-prev':()=>{state.templatePage=Math.max(1,state.templatePage-1);void templateCenter(state.templateKind);},
    'template-page-next':()=>{state.templatePage+=1;void templateCenter(state.templateKind);},
    'template-page-current':()=>toast('当前页',`第 ${state.templatePage} 页。`),
    'quote-date-filter':()=>dateFilterForm('quote'),'order-date-filter':()=>dateFilterForm('order'),'apply-date-filter':()=>applyDateFilter(el.dataset.module,el.dataset.clear==='true'),
    'send-chat':()=>void sendAgentMessage(Number(el.dataset.agent)),
    'send-mail-chat':()=>void sendMailAgentMessage(),
    'stop-mail-chat':()=>stopMailAgentMessage(),
    'mail-chat-quick':()=>void sendMailAgentMessage(el.dataset.prompt||''),
    'choose-mail-chat-image':()=>document.getElementById('mailChatImageInput')?.click(),
    'choose-mail-chat-file':()=>document.getElementById('mailChatFileInput')?.click(),
    'remove-mail-chat-attachment':()=>removeMailChatAttachment(el.dataset.index),
    'stop-chat':()=>stopAgentMessage(Number(el.dataset.agent)),
    'choose-chat-image':()=>document.getElementById('chatImageInput')?.click(),
    'choose-chat-file':()=>document.getElementById('chatFileInput')?.click(),
    'remove-chat-attachment':()=>removeChatAttachment(el.dataset.agent,el.dataset.index),
    'retry-chat':()=>void sendAgentMessage(Number(el.dataset.agent),el.dataset.message||''),
    'chat-quick-prompt':()=>void sendAgentMessage(Number(el.dataset.agent),el.dataset.prompt||''),
    'agent-allowlist':()=>openAgentAllowlist(Number(el.dataset.agent)),
    'save-agent-allowlist':()=>void saveAgentAllowlist(Number(el.dataset.agent)),
    'mock-ocr':customerOCRModal,'choose-customer-ocr':()=>document.getElementById('customerOCRInput')?.click(),
  };
  const handler = actions[action];
  if (!handler) return;
  if (action === 'refresh' || action.startsWith('refresh-')) {
    void runRefreshAction(action, handler);
    return;
  }
  handler();
});

// Keep primary navigation responsive even when another component stops
// propagation on a delegated click event.
document.querySelectorAll('.main-nav .nav-item[data-page]').forEach(item => {
  item.addEventListener('click', () => setPage(item.dataset.page));
});

document.getElementById('globalSearch')?.addEventListener('focus',e=>{openCommand(e.target.value);e.target.blur();});
document.getElementById('globalSearch')?.addEventListener('keydown',e=>{if(e.key==='Enter')openCommand(e.target.value);});
document.getElementById('commandInput')?.addEventListener('input',e=>renderCommandResults(e.target.value));
document.getElementById('modalBackdrop').addEventListener('click',e=>{if(state.modalDismissOnBackdrop){if(e.target===e.currentTarget)requestCloseModal();}});
document.getElementById('drawerBackdrop').addEventListener('click',e=>{if(e.target===e.currentTarget)closeDrawer();});
document.getElementById('commandBackdrop').addEventListener('click',e=>{if(e.target===e.currentTarget)closeCommand();});
window.addEventListener('hashchange',()=>{
  const page=location.hash.slice(1);
  if(pageMeta[page]&&page!==state.page)setPage(page);
});
document.addEventListener('keydown',e=>{
  if((e.ctrlKey||e.metaKey)&&e.key.toLowerCase()==='k'){e.preventDefault();openCommand();}
  if(e.key==='Escape'){
    if (!document.getElementById('modalBackdrop').hidden) {
      requestCloseModal();
      return;
    }
    closeDrawer();closeCommand();document.getElementById('sidebar').classList.remove('open');
  }
});

const initialPage=location.hash.slice(1);
if(pageMeta[initialPage] && !['skills','memory'].includes(initialPage))state.page=initialPage;
try {
  const savedNews = JSON.parse(localStorage.getItem('sta100-news-settings') || 'null');
  if (savedNews) {
    state.newsCountries = savedNews.countries || state.newsCountries;
    state.newsTopics = savedNews.topics || state.newsTopics;
    state.newsFetchLimit = Number.isInteger(savedNews.fetchLimit) && savedNews.fetchLimit >= 1 && savedNews.fetchLimit <= 100 ? savedNews.fetchLimit : state.newsFetchLimit;
    state.newsShowLimit = Number.isInteger(savedNews.showLimit) && savedNews.showLimit >= 1 && savedNews.showLimit <= 100 ? savedNews.showLimit : state.newsShowLimit;
    state.newsFrequency = ['1小时','2小时','3小时','6小时','8小时','12小时','24小时'].includes(savedNews.frequency) ? savedNews.frequency : state.newsFrequency;
    state.newsSources = savedNews.sources || state.newsSources;
    state.newsMediaIDs = Array.isArray(savedNews.mediaIds) ? savedNews.mediaIds : state.newsMediaIDs;
    state.newsMediaCategories = Array.isArray(savedNews.mediaCategories) ? savedNews.mediaCategories : state.newsMediaCategories;
    state.newsCustomSources = savedNews.customSources ?? state.newsCustomSources;
  }
  state.agentInternetAllowlists = JSON.parse(localStorage.getItem('sta100-agent-allowlists') || '{}') || {};
} catch {
  localStorage.removeItem('sta100-news-settings');
  localStorage.removeItem('sta100-agent-allowlists');
}
applyTheme();
applyTranslations();
applyEmojiRenderingMode();
void initBranding();
void initAuth();
