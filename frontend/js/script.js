document.addEventListener('DOMContentLoaded', () => {
    const canvas = document.getElementById('simulationCanvas');
    if (!canvas) {
        console.error('Canvas element not found.');
        return;
    }

    const ctx = canvas.getContext('2d');
    const canvasContainer = document.getElementById('canvasContainer');
    const startButton = document.getElementById('startButton');
    const stepButton = document.getElementById('stepButton');
    const autoStepButton = document.getElementById('autoStepButton');
    const stopButton = document.getElementById('stopButton');
    const numUAVsInput = document.getElementById('numUAVsInput');
    const currentTimeDisplay = document.getElementById('currentTime');
    const simulationStatusDisplay = document.getElementById('simulationStatus');
    const messagesDisplay = document.getElementById('messages');
    const macLogContainer = document.getElementById('macLogContainer');
    const expRoundsInput = document.getElementById('expRoundsInput');
    const expPairsCountInput = document.getElementById('expPairsCountInput');
    const generatePairsButton = document.getElementById('generatePairsButton');
    const startExperimentButton = document.getElementById('startExperimentButton');
    const expStatusMessage = document.getElementById('expStatusMessage');
    const expCompletedRounds = document.getElementById('expCompletedRounds');
    const expTotalRounds = document.getElementById('expTotalRounds');
    const expTotalDeliveryTime = document.getElementById('expTotalDeliveryTime');
    const expAvgDeliveryTime = document.getElementById('expAvgDeliveryTime');
    const expTotalAoI = document.getElementById('expTotalAoI');
    const expAvgAoI = document.getElementById('expAvgAoI');
    const experimentPathsDisplay = document.getElementById('experimentPathsDisplay');

    const API_BASE_URL = 'http://127.0.0.1:5001/api';
    const UAV_RADIUS = 5;
    const BASE_CANVAS_SIZE = 600;

    let currentUAVs = [];
    let currentPackets = [];
    let currentGridConfig = null;
    let currentProtocol = 'UNKNOWN';
    let uavMap = new Map();
    let autoSteppingInterval = null;
    let experimentPollingInterval = null;
    let staticExperimentPaths = [];
    let allExperimentRoundsData = [];
    let previousExperimentStatus = null;

    async function apiCall(endpoint, method = 'GET', body = null) {
        try {
            const options = {
                method,
                headers: {
                    'Content-Type': 'application/json'
                }
            };

            if (method.toUpperCase() !== 'GET' && method.toUpperCase() !== 'HEAD') {
                options.body = JSON.stringify(body || {});
            }

            const response = await fetch(`${API_BASE_URL}/${endpoint}`, options);
            const text = await response.text();
            const data = text ? JSON.parse(text) : null;
            return { ok: response.ok, status: response.status, data };
        } catch (error) {
            console.error(`API call to ${endpoint} failed:`, error);
            displayMessage(`连接后端失败: ${error.message}`, true);
            return { ok: false, status: 0, data: null };
        }
    }

    function updateUIFromState(stateData) {
        if (!stateData) {
            return;
        }

        if (experimentPollingInterval === null) {
            currentUAVs = stateData.uavs || [];
            updateUAVMap(currentUAVs);
            currentPackets = stateData.packets || [];
        }

        currentGridConfig = stateData.grid_config || null;
        if (stateData.protocol) {
            currentProtocol = stateData.protocol;
        }

        updateCanvasDisplay();

        if (stateData.mac_packet_status) {
            renderMacLog(stateData.mac_packet_status.map((pkt) =>
                `Pkt:${pkt.id} [${pkt.status}] holder:${pkt.current_holder_id} hop:${pkt.current_hop_index} retrans:${pkt.retransmission_count} path:${(pkt.actual_hops || []).join('->')}`
            ));
        } else if (stateData.mac_log) {
            renderMacLog(stateData.mac_log);
        }

        currentTimeDisplay.textContent = (stateData.time !== undefined ? stateData.time : 0.0).toFixed(2);
        simulationStatusDisplay.textContent = stateData.status || '未知';

        const isRunning = stateData.status === 'running';
        const isExperimentRunning = experimentPollingInterval !== null;
        stepButton.disabled = !isRunning || isExperimentRunning;
        autoStepButton.disabled = !isRunning || isExperimentRunning;
        stopButton.disabled = !isRunning || isExperimentRunning;
    }

    function redrawCanvas() {
        if (!ctx) {
            return;
        }

        ctx.save();
        ctx.clearRect(0, 0, canvas.width, canvas.height);

        const scale = getScale(canvas);
        ctx.scale(scale, scale);

        if (currentGridConfig) {
            drawGridBackground(ctx);
        }

        currentUAVs.forEach((uav) => drawUAV(ctx, uav));

        if (staticExperimentPaths.length > 0) {
            drawMultiplePathsSimple(ctx, staticExperimentPaths);
        }

        currentPackets.forEach((packet) => {
            const holderUAV = uavMap.get(packet.current_holder_id);
            if (holderUAV) {
                drawPacket(ctx, holderUAV, packet);
            }
        });

        ctx.restore();
    }

    function updateCanvasDisplay() {
        if (!canvasContainer) {
            return;
        }

        canvasContainer.classList.add('single-canvas');
        updateCanvasSizeToContainer();
    }

    function setCanvasSize(canvasElement, width, height) {
        if (!canvasElement) {
            return;
        }

        canvasElement.width = width;
        canvasElement.height = height;
    }

    function updateCanvasSizeToContainer() {
        const canvasPanel = canvas.closest('.canvas-panel');
        if (!canvasPanel) {
            return;
        }

        const containerWidth = canvasPanel.clientWidth;
        const actualWidth = Math.max(300, containerWidth - 20);
        setCanvasSize(canvas, actualWidth, actualWidth);
        redrawCanvas();
    }

    window.addEventListener('resize', () => {
        updateCanvasSizeToContainer();
    });

    function drawGridBackground(context) {
        const { rows, cols, prr_map: prrMap, width, height } = currentGridConfig;
        if (!rows || !cols || !prrMap) {
            return;
        }

        const cellWidth = width / cols;
        const cellHeight = height / rows;
        for (let r = 0; r < rows; r += 1) {
            for (let c = 0; c < cols; c += 1) {
                const prr = prrMap[r][c];
                const greenVal = Math.floor(255 * prr);
                const redVal = Math.floor(255 * (1 - prr));
                const alpha = 0.4 * (1 - prr) + 0.05;

                context.fillStyle = `rgba(${redVal}, ${greenVal}, 0, ${alpha})`;
                context.fillRect(c * cellWidth, r * cellHeight, cellWidth, cellHeight);
                context.fillStyle = '#555';
                context.font = '14px Arial';
                context.textAlign = 'center';
                context.textBaseline = 'middle';
                context.fillText(`${prr.toFixed(2)}`, c * cellWidth + cellWidth / 2, r * cellHeight + cellHeight / 2);
            }
        }

        context.textAlign = 'start';
        context.textBaseline = 'alphabetic';
    }

    function getScale(canvasElement) {
        if (!canvasElement) {
            return 1;
        }

        return canvasElement.width / BASE_CANVAS_SIZE;
    }

    function drawUAV(context, uav) {
        if (typeof uav.x !== 'number' || typeof uav.y !== 'number') {
            return;
        }

        context.beginPath();
        context.arc(uav.x, uav.y, UAV_RADIUS, 0, Math.PI * 2);
        context.fillStyle = uav.color || 'gray';
        context.fill();
        context.strokeStyle = 'black';
        context.lineWidth = 1;
        context.stroke();
        context.fillStyle = 'black';
        context.font = '12px Arial';
        context.fillText(uav.id, uav.x + UAV_RADIUS, uav.y - UAV_RADIUS);
    }

    function drawPacket(context, uav, packet) {
        const packetSize = 6;
        const packetOffsetX = -12;
        const packetOffsetY = -12;

        context.save();
        if (packet.status === 'delivered') {
            context.fillStyle = 'lime';
        } else if ((packet.status || '').startsWith('failed')) {
            context.fillStyle = 'black';
        } else {
            context.fillStyle = 'orange';
        }

        context.fillRect(uav.x + packetOffsetX, uav.y + packetOffsetY, packetSize, packetSize);
        context.lineWidth = 1;
        context.strokeStyle = 'black';
        context.strokeRect(uav.x + packetOffsetX, uav.y + packetOffsetY, packetSize, packetSize);
        context.restore();
    }

    function drawMultiplePathsSimple(context, pathsData) {
        const colors = ['#FF4136', '#0074D9', '#2ECC40', '#FFDC00', '#B10DC9', '#FF851B', '#7FDBFF', '#3D9970'];

        pathsData.forEach((pathInfo, index) => {
            if (pathInfo.path) {
                drawPathSimple(context, pathInfo.path, colors[index % colors.length]);
            }
        });
    }

    function drawPathSimple(context, pathNodeIds, color) {
        if (!Array.isArray(pathNodeIds) || pathNodeIds.length < 2) {
            return;
        }

        for (let i = 0; i < pathNodeIds.length - 1; i += 1) {
            const uav1 = uavMap.get(pathNodeIds[i]);
            const uav2 = uavMap.get(pathNodeIds[i + 1]);
            if (uav1 && uav2) {
                drawArrowSimple(context, uav1.x, uav1.y, uav2.x, uav2.y, 10, color, 2);
            }
        }
    }

    function drawArrowSimple(context, fromX, fromY, toX, toY, arrowSize = 10, color = 'rgba(255, 0, 0, 0.7)', lineWidth = 2) {
        const angle = Math.atan2(toY - fromY, toX - fromX);
        context.save();
        context.strokeStyle = color;
        context.fillStyle = color;
        context.lineWidth = lineWidth;
        context.setLineDash([]);

        context.beginPath();
        context.moveTo(fromX, fromY);
        context.lineTo(toX, toY);
        context.stroke();

        context.beginPath();
        context.moveTo(toX, toY);
        context.lineTo(toX - arrowSize * Math.cos(angle - Math.PI / 6), toY - arrowSize * Math.sin(angle - Math.PI / 6));
        context.lineTo(toX - arrowSize * Math.cos(angle + Math.PI / 6), toY - arrowSize * Math.sin(angle + Math.PI / 6));
        context.closePath();
        context.fill();
        context.restore();
    }

    function updateUAVMap(uavs) {
        uavMap.clear();
        uavs.forEach((uav) => uavMap.set(uav.id, uav));
    }

    function displayMessage(text, isError = false) {
        if (!messagesDisplay) {
            return;
        }

        messagesDisplay.textContent = text;
        messagesDisplay.style.color = isError ? 'red' : 'green';
    }

    function renderMacLog(logEntries) {
        if (!macLogContainer || !Array.isArray(logEntries)) {
            return;
        }

        macLogContainer.textContent = logEntries.slice().reverse().join('\n');
        macLogContainer.scrollTop = 0;
    }

    async function initializeApp() {
        displayMessage('正在连接到后端...', false);

        try {
            const configResult = await apiCall('simulation/config');
            if (configResult.ok && configResult.data) {
                currentProtocol = configResult.data.protocol || 'UNKNOWN';
            }
        } catch (error) {
            console.warn('无法获取协议配置，继续使用默认值。', error);
        }

        updateCanvasDisplay();

        const result = await apiCall('simulation/state');
        if (result.ok && result.data) {
            updateUIFromState(result.data);
            displayMessage('连接成功。', false);
        } else {
            displayMessage(result.data?.error || '获取初始状态失败。', true);
        }

        redrawCanvas();
    }

    async function startSimulation() {
        displayMessage('正在启动仿真...', false);

        const result = await apiCall('simulation/start', 'POST', {
            num_uavs: parseInt(numUAVsInput.value, 10)
        });

        if (result.ok && result.data) {
            updateUIFromState(result.data.current_state);
            displayMessage(result.data.status_message, false);
            clearAllPathDisplays();
        } else {
            displayMessage(result.data?.error || '启动失败。', true);
        }

        redrawCanvas();
    }

    async function stopSimulation() {
        stopAutoStepping();
        const result = await apiCall('simulation/stop', 'POST');
        if (result.ok && result.data) {
            updateUIFromState(result.data.current_state);
            displayMessage(result.data.status_message, false);
        }
        redrawCanvas();
    }

    async function stepSimulation() {
        const result = await apiCall('simulation/step', 'POST', { time_increment: 0.1 });
        if (result.ok && result.data) {
            updateUIFromState(result.data.current_state);
        } else {
            stopAutoStepping();
        }
        redrawCanvas();
    }

    function stopAutoStepping() {
        if (!autoSteppingInterval) {
            return;
        }

        clearInterval(autoSteppingInterval);
        autoSteppingInterval = null;
        autoStepButton.textContent = '自动运行';
    }

    function toggleAutoStepping() {
        if (autoSteppingInterval) {
            stopAutoStepping();
            return;
        }

        autoSteppingInterval = setInterval(stepSimulation, 100);
        autoStepButton.textContent = '停止自动';
    }

    function clearAllPathDisplays() {
        staticExperimentPaths = [];
        allExperimentRoundsData = [];
        previousExperimentStatus = null;

        if (experimentPathsDisplay) {
            experimentPathsDisplay.innerHTML = '';
        }

        startExperimentButton.disabled = true;
    }

    function setManualControlsDisabled(disabled) {
        startButton.disabled = disabled;
        stepButton.disabled = disabled;
        autoStepButton.disabled = disabled;
        stopButton.disabled = disabled;
        generatePairsButton.disabled = disabled;
    }

    function renderExperimentPaths(roundsData) {
        if (!experimentPathsDisplay) {
            return;
        }

        experimentPathsDisplay.innerHTML = '';
        if (!Array.isArray(roundsData) || roundsData.length === 0) {
            return;
        }

        roundsData.forEach((roundData) => {
            const roundContainer = document.createElement('div');
            const roundHeader = document.createElement('p');
            roundHeader.style.fontWeight = 'bold';
            roundHeader.style.margin = '10px 0 5px 0';
            roundHeader.style.borderBottom = '1px solid #ccc';
            roundHeader.textContent = `--- 第 ${roundData.round} 轮 ---`;
            roundContainer.appendChild(roundHeader);

            if (Array.isArray(roundData.paths) && roundData.paths.length > 0) {
                roundData.paths.forEach((pathInfo) => {
                    const pathString = Array.isArray(pathInfo.path) ? pathInfo.path.join(' -> ') : 'N/A';
                    const el = document.createElement('div');
                    el.textContent = `[${pathInfo.source} -> ${pathInfo.destination}]: ${pathString}`;
                    roundContainer.appendChild(el);
                });
            } else {
                const el = document.createElement('div');
                el.style.fontStyle = 'italic';
                el.textContent = '(无有效路径记录)';
                roundContainer.appendChild(el);
            }

            experimentPathsDisplay.appendChild(roundContainer);
        });
    }

    async function refreshFullStateAndRedraw() {
        const result = await apiCall('simulation/state');
        if (result.ok && result.data) {
            updateUIFromState(result.data);
            redrawCanvas();
        }
    }

    async function handleGeneratePairsClick() {
        clearAllPathDisplays();
        displayMessage('正在生成随机源-目标对...', false);

        const pairCount = parseInt(expPairsCountInput.value, 10);
        if (Number.isNaN(pairCount) || pairCount <= 0) {
            displayMessage('请输入有效的源-目标对数量。', true);
            return;
        }

        const result = await apiCall('experiment/generate-pairs', 'POST', { pair_count: pairCount });
        if (result.ok && result.data?.pairs?.length > 0) {
            staticExperimentPaths = result.data.pairs.map((pair) => ({
                ...pair,
                path: Array.isArray(pair.path) ? [...pair.path] : pair.path
            }));

            displayMessage(result.data.message, false);
            await refreshFullStateAndRedraw();
            renderExperimentPaths([{ round: '初始', paths: staticExperimentPaths }]);
            startExperimentButton.disabled = false;
        } else {
            displayMessage(result.data?.error || '生成源-目标对失败。', true);
            staticExperimentPaths = [];
            startExperimentButton.disabled = true;
        }
    }

    async function handleStartExperimentClick() {
        const totalRounds = parseInt(expRoundsInput.value, 10) || 1;
        if (staticExperimentPaths.length === 0) {
            displayMessage('请先生成源-目标对。', true);
            return;
        }

        setManualControlsDisabled(true);
        displayMessage('正在启动批处理实验...', false);
        expTotalRounds.textContent = totalRounds;

        const result = await apiCall('experiment/start', 'POST', {
            total_rounds: totalRounds,
            pairs: staticExperimentPaths,
            num_uavs: parseInt(numUAVsInput.value, 10) || 200
        });

        if (result.ok && result.data) {
            previousExperimentStatus = { completed_rounds: 0, current_paths: [] };
            displayMessage(result.data.message, false);
            experimentPollingInterval = setInterval(pollExperimentStatus, 200);
        } else {
            displayMessage(result.data?.error || '启动实验失败。', true);
            setManualControlsDisabled(false);
        }
    }

    async function pollExperimentStatus() {
        if (!previousExperimentStatus) {
            return;
        }

        const result = await apiCall('experiment/status');
        if (!result.ok || !result.data) {
            stopExperimentPolling('连接后端失败，停止轮询。');
            return;
        }

        const statusData = result.data;
        expStatusMessage.textContent = statusData.message;
        expCompletedRounds.textContent = statusData.completed_rounds;
        expTotalDeliveryTime.textContent = (statusData.total_delivery_time || 0).toFixed(2);
        expAvgDeliveryTime.textContent = (statusData.average_delivery_time || 0).toFixed(2);
        expTotalAoI.textContent = (statusData.total_aoi || 0).toFixed(2);
        expAvgAoI.textContent = (statusData.average_aoi || 0).toFixed(2);

        if (statusData.completed_rounds > previousExperimentStatus.completed_rounds) {
            for (let i = previousExperimentStatus.completed_rounds + 1; i <= statusData.completed_rounds; i += 1) {
                const pathsForCompletedRound = previousExperimentStatus.current_paths || [];
                const roundExists = allExperimentRoundsData.some((roundData) => roundData.round === i);
                if (!roundExists) {
                    allExperimentRoundsData.push({
                        round: i,
                        paths: pathsForCompletedRound
                    });
                }
            }
            renderExperimentPaths(allExperimentRoundsData);
        }

        previousExperimentStatus = statusData;

        if (!statusData.is_running) {
            stopExperimentPolling(statusData.message);
        }
    }

    async function refreshMacLogOnly() {
        const result = await apiCall('simulation/state');
        if (!result.ok || !result.data) {
            renderMacLog([]);
            return;
        }

        const stateData = result.data;
        if (stateData.mac_packet_status) {
            const eventsByTime = {};
            stateData.mac_packet_status.forEach((pkt) => {
                if (Array.isArray(pkt.event_history) && pkt.event_history.length > 0) {
                    pkt.event_history.forEach((ev) => {
                        if (ev.event === 'waiting') {
                            return;
                        }

                        const timeSlice = ev.sim_time !== undefined ? ev.sim_time : 0;
                        if (!eventsByTime[timeSlice]) {
                            eventsByTime[timeSlice] = [];
                        }

                        let nextHop;
                        if (Array.isArray(pkt.path) && ev.hop !== undefined && ev.hop + 1 < pkt.path.length) {
                            nextHop = pkt.path[ev.hop + 1];
                        }

                        const holderText = nextHop ? `${ev.holder}->${nextHop}` : `${ev.holder}`;
                        let desc = `Pkt:${pkt.id} [${ev.event}] ${holderText} hop:${ev.hop + 1}`;
                        if (ev.info) {
                            desc += ` info:${ev.info}`;
                        }
                        eventsByTime[timeSlice].push(desc);
                    });
                } else {
                    if (!eventsByTime[0]) {
                        eventsByTime[0] = [];
                    }
                    eventsByTime[0].push(
                        `Pkt:${pkt.id} [${pkt.status}] holder:${pkt.current_holder_id} hop:${pkt.current_hop_index} retrans:${pkt.retransmission_count} path:${(pkt.actual_hops || []).join('->')}`
                    );
                }
            });

            const sortedTimes = Object.keys(eventsByTime).map(Number).sort((a, b) => a - b);
            const lines = [];
            sortedTimes.forEach((timeSlice) => {
                lines.push(`--- 时间片 ${timeSlice} ---`);
                lines.push(...eventsByTime[timeSlice]);
            });
            renderMacLog(lines);
        } else if (stateData.mac_log) {
            renderMacLog(stateData.mac_log);
        } else {
            renderMacLog([]);
        }
    }

    function stopExperimentPolling(finalMessage) {
        if (experimentPollingInterval) {
            clearInterval(experimentPollingInterval);
            experimentPollingInterval = null;
        }

        setManualControlsDisabled(false);
        startExperimentButton.disabled = true;
        previousExperimentStatus = null;
        displayMessage(finalMessage || '实验已结束。', false);
        expStatusMessage.textContent = finalMessage || '实验已结束。';
        refreshMacLogOnly();
        refreshFinalPathsDisplay();
    }

    async function refreshFinalPathsDisplay() {
        const result = await apiCall('experiment/status');
        if (!result.ok || !result.data || !Array.isArray(result.data.final_paths)) {
            return;
        }

        const initialRound = {
            round: '初始',
            paths: staticExperimentPaths.map((pathInfo) => ({
                source: pathInfo.source,
                destination: pathInfo.destination,
                path: pathInfo.path
            }))
        };

        const actualRounds = Array.isArray(result.data.all_actual_paths)
            ? result.data.all_actual_paths.map((roundPaths, idx) => ({
                round: `${idx + 1}`,
                paths: roundPaths.map((pathInfo) => ({
                    source: pathInfo.source,
                    destination: pathInfo.destination,
                    path: pathInfo.actual_hops
                }))
            }))
            : [];

        renderExperimentPaths([initialRound, ...actualRounds]);
    }

    startButton.addEventListener('click', startSimulation);
    stepButton.addEventListener('click', stepSimulation);
    autoStepButton.addEventListener('click', toggleAutoStepping);
    stopButton.addEventListener('click', stopSimulation);
    generatePairsButton.addEventListener('click', handleGeneratePairsClick);
    startExperimentButton.addEventListener('click', handleStartExperimentClick);

    updateCanvasDisplay();
    initializeApp();
});
