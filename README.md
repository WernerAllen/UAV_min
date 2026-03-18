# UAV Demo

## 项目要解决的问题

本项目核心要解决的是：

- 在应急监测、灾害救援、协同搜索等任务中，无人机集群需要持续共享位置、环境和目标状态等信息，而这些信息是否“足够新鲜”会直接影响协同决策效果。
- 与静态网络不同，无人机集群网络具有高度动态拓扑，节点持续移动，链路会频繁变化甚至中断，导致传统路由方法容易失效。
- 在数据从源节点发送到目标节点的过程中，目标节点位置本身也可能已经变化，源节点拿到的往往是过时位置，从而造成绕路、重传和更大的时延。
- 当多个节点并发传输时，还会出现链路干扰、排队等待和丢包重传，进一步增加信息送达时间。

这个问题归结为动态无人机群网络中的信息时效性优化问题，即尽量降低 Age of Information, AoI。对应到工程实现上，本项目的目标是：

- 在动态无人机网络场景下，模拟并验证 `PTP`、`MTP`、`DHYTP` 等协议的路由与转发行为；
- 尽量降低由于节点移动、目标位置不确定、链路干扰和多跳传输带来的路由时延、排队时延和重传时延；
- 为此协议思路提供一个可运行、可观察、可批量实验的前后端仿真平台。

## 当前项目功能

### 1. 仿真控制

- 支持启动或重置一轮无人机网络仿真
- 支持暂停、自动运行和单步推进
- 支持按配置生成无人机数量、移动状态和通信拓扑

### 2. 前端可视化

- 展示无人机节点分布与链路拓扑
- 展示仿真运行状态、时间和基础统计信息
- 展示 MAC 层传输日志
- 展示批处理实验中每一轮的路径结果和最终实际路径

### 3. 批处理实验

- 支持随机生成源节点-目标节点对
- 支持按轮次执行批处理实验
- 支持轮询实验状态并返回当前进度
- 支持汇总返回 `completed_rounds`、`final_paths`、`all_actual_paths`

### 4. 路由协议

- 支持 `PTP`、`MTP`、`DHYTP` 三种协议切换
- `MTP` 和 `DHYTP` 为当前瘦身后的轻量兼容版本
- 协议切换通过 [backend/simulation_config.py](./backend/simulation_config.py) 中的 `ROUTING_MODEL` 配置完成

## 技术栈

- 后端：Python、Flask、Flask-Cors
- 前端：原生 HTML / CSS / JavaScript
- 数值计算：NumPy

## 目录结构

```text
.
├── backend
│   ├── app.py
│   ├── experiment_manager.py
│   ├── simulation_manager.py
│   ├── simulation_config.py
│   ├── core
│   ├── mac_layer
│   ├── models
│   └── protocols
├── frontend
│   ├── index.html
│   ├── css
│   └── js
├── requirements.txt
└── README.md
```

## 环境要求

- Python 3.10 及以上
- Windows / Linux 均可

## 安装依赖

```powershell
python -m venv .venv
.\.venv\Scripts\Activate.ps1
pip install -r requirements.txt
```

当前依赖见 [requirements.txt](./requirements.txt)：

## 启动方式

### 1. 启动后端

```powershell
cd backend
python app.py
```

默认监听：

- `http://127.0.0.1:5001`

### 2. 启动前端

推荐使用静态文件服务器打开前端：

```powershell
cd frontend
python -m http.server 8000
```

浏览器访问：

- `http://127.0.0.1:8000`

前端默认请求后端：

- `http://127.0.0.1:5001/api`

## 使用流程

1. 启动后端。
2. 打开前端页面。
3. 点击“开始/重置”初始化仿真。
4. 点击“1. 生成随机源-目标对”。
5. 点击“2. 开始执行实验”。
6. 在右侧查看实验状态、统计信息和路径结果。

## 协议说明

协议选择在 [simulation_config.py](./backend/simulation_config.py) 中配置：

```python
ROUTING_MODEL = "MTP"
```

可选值：

- `"PTP"`
- `"MTP"`
- `"DHYTP"`

当前协议实现说明：

- `PTP`：基础点对点路由
- `MTP`：轻量化版本，保留树构建等待与下一跳选择接口
- `DHyTP`：轻量化混合版本，建树阶段按 PTP 运行，完成后切换到简化版 MTP

## 当前后端接口

### 仿真接口

- `POST /api/simulation/start`
- `POST /api/simulation/step`
- `GET /api/simulation/state`
- `POST /api/simulation/stop`
- `GET /api/simulation/config`

### 批处理实验接口

- `POST /api/experiment/generate-pairs`
- `POST /api/experiment/start`
- `GET /api/experiment/status`

## 已验证的链路

当前仓库已验证以下基础流程可运行：

- 后端语法检查通过
- 前端脚本语法检查通过
- `generate-pairs -> start -> status` 批处理主链路可跑通
- `completed_rounds`、`final_paths`、`all_actual_paths` 能正常返回

## 注意事项

- 如果前端提示无法连接后端，先确认 `5001` 端口已启动。
- 如果修改了后端代码，请重启后端进程。
- Windows 下建议使用 PowerShell 启动；项目已对标准输出编码做兼容处理。
