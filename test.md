# WakaTime 卡片集合

## 已实现的卡片

### 今日活动（实时刷新）
```wakatime
view: today
```

### 近 7 天活动（柱状图）
```wakatime
view: range
days: 7
```

### 近 30 天活动（柱状图）
```wakatime
view: range
days: 30
```

### 近 90 天活动（热力图）
```wakatime
view: range
days: 90
```

### 近 365 天活动（热力图）
```wakatime
view: range
days: 365
```

### 总览摘要
```wakatime
view: summary
```

---

## 显示规则

| 天数范围 | 显示形式 | 说明 |
|---------|---------|------|
| ≤ 30 天 | 柱状图 | 适合看具体数值，精确到每天 |
| > 30 天 | 热力图 | GitHub 风格贡献图，适合看整体趋势 |
