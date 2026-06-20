import { defineStore } from 'pinia'
import { ref, computed } from 'vue'

export interface MCScenario {
  id: string
  name: string
  description: string
  params: Record<string, number>
  category: string
  paramDefs?: ParamDef[]
}

export interface ParamDef {
  key: string
  label: string
  min: number
  max: number
  step: number
  description?: string
}

export interface PresetTemplate {
  id: string
  name: string
  description: string
  params: Record<string, number>
  isRecommended?: boolean
}

export interface MCResult {
  scenario: string
  iterations: number
  estimate: number
  trueValue?: number
  error?: number
  samples: number[]
  convergence: number[]
}

export interface HypTestResult {
  testType: string
  statistic: number
  pValue: number
  significant: boolean
  alpha: number
  df?: number
}

function normalRandom(): number {
  let u = 0, v = 0
  while (u === 0) u = Math.random()
  while (v === 0) v = Math.random()
  return Math.sqrt(-2.0 * Math.log(u)) * Math.cos(2.0 * Math.PI * v)
}

function runMC(scenario: MCScenario, n: number): MCResult {
  const samples: number[] = []
  const convergence: number[] = []

  if (scenario.id === 'pi') {
    let inside = 0
    for (let i = 0; i < n; i++) {
      const x = Math.random() * 2 - 1, y = Math.random() * 2 - 1
      if (x * x + y * y <= 1) inside++
      samples.push(x * x + y * y <= 1 ? 1 : 0)
      convergence.push((inside / (i + 1)) * 4)
    }
    const estimate = (inside / n) * 4
    return { scenario: 'pi', iterations: n, estimate, trueValue: Math.PI, error: Math.abs(estimate - Math.PI), samples, convergence }
  }
  if (scenario.id === 'brownian') {
    let pos = 0
    const dt = scenario.params.dt || 0.01
    for (let i = 0; i < n; i++) { pos += normalRandom() * Math.sqrt(dt); samples.push(pos) }
    convergence.push(...samples.slice(0, 200))
    return { scenario: 'brownian', iterations: n, estimate: pos, samples, convergence }
  }
  if (scenario.id === 'option') {
    const { S0 = 100, K = 105, r = 0.05, sigma = 0.2, T = 1 } = scenario.params
    let payoffSum = 0
    for (let i = 0; i < n; i++) {
      const ST = S0 * Math.exp((r - 0.5 * sigma * sigma) * T + sigma * Math.sqrt(T) * normalRandom())
      const p = Math.max(ST - K, 0); payoffSum += p; samples.push(p)
      if ((i + 1) % 50 === 0) convergence.push((payoffSum / (i + 1)) * Math.exp(-r * T))
    }
    return { scenario: 'option', iterations: n, estimate: (payoffSum / n) * Math.exp(-r * T), samples, convergence }
  }
  if (scenario.id === 'random_walk') {
    let pos = 0
    for (let i = 0; i < n; i++) { pos += Math.random() > 0.5 ? 1 : -1; samples.push(pos) }
    convergence.push(...samples.slice(0, 200))
    return { scenario: 'random_walk', iterations: n, estimate: pos, samples, convergence }
  }
  if (scenario.id === 'diffusion') {
    const { D = 1, dt = 0.01 } = scenario.params
    let x = 0, y = 0
    for (let i = 0; i < n; i++) {
      x += normalRandom() * Math.sqrt(2 * D * dt); y += normalRandom() * Math.sqrt(2 * D * dt)
      samples.push(Math.sqrt(x * x + y * y))
    }
    convergence.push(...samples.slice(0, 200))
    return { scenario: 'diffusion', iterations: n, estimate: Math.sqrt(x * x + y * y), samples, convergence }
  }
  // gambler
  const { p = 0.45, bankroll = 50, goal = 100 } = scenario.params
  let ruinCount = 0
  for (let i = 0; i < n; i++) {
    let money = bankroll
    let steps = 0
    while (money > 0 && money < goal && steps < 10000) { money += Math.random() < p ? 1 : -1; steps++ }
    if (money <= 0) ruinCount++
    samples.push(money <= 0 ? 0 : 1)
    convergence.push(ruinCount / (i + 1))
  }
  return { scenario: 'gambler', iterations: n, estimate: ruinCount / n, samples, convergence }
}

export const SCENARIOS: MCScenario[] = [
  { id: 'pi', name: '圆周率π估算', description: '随机投点估算π值，观察收敛过程', params: {}, category: '基础' },
  {
    id: 'brownian',
    name: '布朗运动模拟',
    description: '粒子热运动随机路径模拟',
    params: { dt: 0.01 },
    category: '物理',
    paramDefs: [
      { key: 'dt', label: '时间步长', min: 0.001, max: 0.1, step: 0.001, description: '每步时间间隔' }
    ]
  },
  {
    id: 'option',
    name: '欧式期权定价',
    description: 'Black-Scholes期权价格蒙特卡洛估算',
    params: { S0: 100, K: 105, r: 0.05, sigma: 0.2, T: 1 },
    category: '金融',
    paramDefs: [
      { key: 'S0', label: '初始价格 S0', min: 10, max: 500, step: 1, description: '标的资产当前价格' },
      { key: 'K', label: '行权价格 K', min: 10, max: 500, step: 1, description: '期权执行价格' },
      { key: 'r', label: '无风险利率 r', min: 0, max: 0.2, step: 0.005, description: '年化无风险利率' },
      { key: 'sigma', label: '波动率 σ', min: 0.01, max: 1, step: 0.01, description: '标的资产波动率' },
      { key: 'T', label: '到期时间 T', min: 0.05, max: 5, step: 0.05, description: '期权剩余期限（年）' }
    ]
  },
  { id: 'random_walk', name: '随机游走', description: '一维离散随机游走轨迹模拟', params: {}, category: '基础' },
  {
    id: 'diffusion',
    name: '粒子扩散',
    description: '二维粒子随机扩散位移分析',
    params: { D: 1, dt: 0.01 },
    category: '物理',
    paramDefs: [
      { key: 'D', label: '扩散系数 D', min: 0.1, max: 10, step: 0.1, description: '粒子扩散能力' },
      { key: 'dt', label: '时间步长', min: 0.001, max: 0.1, step: 0.001, description: '每步时间间隔' }
    ]
  },
  {
    id: 'gambler',
    name: '赌徒破产',
    description: '不利赌局下资金耗尽概率估算',
    params: { p: 0.45, bankroll: 50, goal: 100 },
    category: '概率',
    paramDefs: [
      { key: 'p', label: '胜率 p', min: 0.01, max: 0.99, step: 0.01, description: '每局获胜概率' },
      { key: 'bankroll', label: '初始资金', min: 1, max: 500, step: 1, description: '初始赌本' },
      { key: 'goal', label: '目标金额', min: 2, max: 1000, step: 1, description: '停止时的目标金额' }
    ]
  }
]

export const PRESET_TEMPLATES: Record<string, PresetTemplate[]> = {
  brownian: [
    { id: 'b_std', name: '标准配置', description: '推荐默认值，平衡精度与性能', params: { dt: 0.01 }, isRecommended: true },
    { id: 'b_fine', name: '高精度', description: '更精细的时间步长，模拟更准确', params: { dt: 0.001 } },
    { id: 'b_fast', name: '快速模拟', description: '较大时间步长，计算更快', params: { dt: 0.05 } },
    { id: 'b_coarse', name: '粗略模拟', description: '最大时间步长，用于快速预览', params: { dt: 0.1 } }
  ],
  option: [
    { id: 'o_std', name: '标准配置', description: '推荐默认值，典型期权参数', params: { S0: 100, K: 105, r: 0.05, sigma: 0.2, T: 1 }, isRecommended: true },
    { id: 'o_itm', name: '实值期权', description: '行权价低于现价，内在价值较高', params: { S0: 100, K: 90, r: 0.05, sigma: 0.2, T: 1 } },
    { id: 'o_atm', name: '平值期权', description: '行权价等于现价，时间价值最高', params: { S0: 100, K: 100, r: 0.05, sigma: 0.2, T: 1 } },
    { id: 'o_otm', name: '虚值期权', description: '行权价高于现价，杠杆效应大', params: { S0: 100, K: 120, r: 0.05, sigma: 0.2, T: 1 } },
    { id: 'o_vol_high', name: '高波动', description: '高波动率环境，期权价值高', params: { S0: 100, K: 105, r: 0.05, sigma: 0.5, T: 1 } },
    { id: 'o_vol_low', name: '低波动', description: '低波动率环境，期权价值低', params: { S0: 100, K: 105, r: 0.05, sigma: 0.1, T: 1 } },
    { id: 'o_short', name: '短期期权', description: '3个月到期，时间价值衰减快', params: { S0: 100, K: 105, r: 0.05, sigma: 0.2, T: 0.25 } },
    { id: 'o_long', name: '长期期权', description: '2年到期，时间价值高', params: { S0: 100, K: 105, r: 0.05, sigma: 0.2, T: 2 } }
  ],
  diffusion: [
    { id: 'd_std', name: '标准配置', description: '推荐默认值，常规扩散模拟', params: { D: 1, dt: 0.01 }, isRecommended: true },
    { id: 'd_slow', name: '慢速扩散', description: '低扩散系数，粒子移动慢', params: { D: 0.3, dt: 0.01 } },
    { id: 'd_fast', name: '快速扩散', description: '高扩散系数，粒子移动快', params: { D: 5, dt: 0.01 } },
    { id: 'd_gas', name: '气体扩散', description: '模拟气体分子高速扩散', params: { D: 10, dt: 0.005 } }
  ],
  gambler: [
    { id: 'g_std', name: '标准配置', description: '推荐默认值，典型赌徒破产场景', params: { p: 0.45, bankroll: 50, goal: 100 }, isRecommended: true },
    { id: 'g_conservative', name: '保守策略', description: '胜率接近公平，资金充足', params: { p: 0.48, bankroll: 80, goal: 100 } },
    { id: 'g_aggressive', name: '冒险策略', description: '低胜率，追求高回报', params: { p: 0.4, bankroll: 30, goal: 100 } },
    { id: 'g_smart', name: '小目标', description: '目标较低，破产风险小', params: { p: 0.45, bankroll: 50, goal: 75 } },
    { id: 'g_dream', name: '大目标', description: '高目标，破产风险极高', params: { p: 0.45, bankroll: 50, goal: 200 } },
    { id: 'g_fair', name: '公平游戏', description: '胜率50%，长期期望为零', params: { p: 0.5, bankroll: 50, goal: 100 } },
    { id: 'g_favorable', name: '有利赌局', description: '胜率>50%，庄家优势在玩家', params: { p: 0.55, bankroll: 50, goal: 100 } }
  ]
}

export const useMCStore = defineStore('mc', () => {
  const currentScenario = ref<MCScenario>(JSON.parse(JSON.stringify(SCENARIOS[0])))
  const iterations = ref(1000)
  const result = ref<MCResult | null>(null)
  const testResult = ref<HypTestResult | null>(null)
  const isRunning = ref(false)
  const currentPresetId = ref<string | null>(null)

  function runSimulation() {
    isRunning.value = true
    setTimeout(() => { result.value = runMC(currentScenario.value, iterations.value); isRunning.value = false }, 10)
  }

  function runTest(g1: number[], g2: number[]) {
    const n1 = g1.length, n2 = g2.length
    const m1 = g1.reduce((a, b) => a + b, 0) / n1
    const m2 = g2.reduce((a, b) => a + b, 0) / n2
    const v1 = g1.reduce((s, x) => s + (x - m1) ** 2, 0) / (n1 - 1)
    const v2 = g2.reduce((s, x) => s + (x - m2) ** 2, 0) / (n2 - 1)
    const se = Math.sqrt(v1 / n1 + v2 / n2)
    const t = (m1 - m2) / se
    const df = Math.round((v1 / n1 + v2 / n2) ** 2 / ((v1 / n1) ** 2 / (n1 - 1) + (v2 / n2) ** 2 / (n2 - 1)))
    const pValue = 2 * (1 - Math.min(0.9999, Math.abs(t) / (Math.abs(t) + Math.sqrt(df))))
    testResult.value = { testType: 'Welch T检验', statistic: Math.round(t * 1000) / 1000, pValue: Math.round(pValue * 10000) / 10000, significant: pValue < 0.05, alpha: 0.05, df }
  }

  function setScenario(s: MCScenario) {
    currentScenario.value = JSON.parse(JSON.stringify(s))
    currentPresetId.value = null
    result.value = null
  }

  function setParam(key: string, value: number) {
    currentScenario.value.params[key] = value
    currentPresetId.value = null
    result.value = null
  }

  function applyPreset(preset: PresetTemplate) {
    Object.keys(preset.params).forEach(key => {
      currentScenario.value.params[key] = preset.params[key]
    })
    currentPresetId.value = preset.id
    result.value = null
  }

  function resetToRecommended() {
    const presets = PRESET_TEMPLATES[currentScenario.value.id]
    if (presets) {
      const recommended = presets.find(p => p.isRecommended)
      if (recommended) {
        applyPreset(recommended)
        return
      }
    }
    const original = SCENARIOS.find(s => s.id === currentScenario.value.id)
    if (original) {
      currentScenario.value.params = JSON.parse(JSON.stringify(original.params))
      currentPresetId.value = null
      result.value = null
    }
  }

  function getRecommendedPreset() {
    const presets = PRESET_TEMPLATES[currentScenario.value.id]
    if (presets) {
      return presets.find(p => p.isRecommended) || null
    }
    return null
  }

  const convergenceData = computed(() => {
    if (!result.value) return [] as [number, number][]
    return result.value.convergence.slice(0, 200).map((v, i): [number, number] => [i, Math.round(v * 100000) / 100000])
  })

  const histogramData = computed(() => {
    if (!result.value) return { xAxis: [] as number[], data: [] as number[] }
    const s = result.value.samples.slice(0, 1000)
    const mn = Math.min(...s), mx = Math.max(...s)
    const bins = 20, bs = (mx - mn) / bins || 1
    const counts = new Array(bins).fill(0)
    s.forEach(v => { counts[Math.min(bins - 1, Math.floor((v - mn) / bs))]++ })
    return { xAxis: Array.from({ length: bins }, (_, i) => Math.round((mn + i * bs) * 100) / 100), data: counts }
  })

  const currentPresets = computed(() => {
    return PRESET_TEMPLATES[currentScenario.value.id] || []
  })

  return {
    currentScenario,
    iterations,
    result,
    testResult,
    isRunning,
    currentPresetId,
    currentPresets,
    convergenceData,
    histogramData,
    runSimulation,
    runTest,
    setScenario,
    setParam,
    applyPreset,
    resetToRecommended,
    getRecommendedPreset
  }
})
