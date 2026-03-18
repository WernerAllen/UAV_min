import sys

from flask import Flask, jsonify, request
from flask_cors import CORS

from experiment_manager import ExperimentManager
from simulation_config import API_DEFAULT_PORT
import simulation_config

for stream in (sys.stdout, sys.stderr):
    if hasattr(stream, "reconfigure"):
        try:
            stream.reconfigure(encoding="utf-8", errors="replace")
        except Exception:
            pass

app = Flask(__name__)
CORS(app, resources={r"/api/*": {"origins": "*"}})

exp_manager = ExperimentManager()
sim_manager = exp_manager.sim_manager


@app.route('/api/simulation/start', methods=['POST'])
def start_simulation_endpoint():
    if exp_manager.is_running:
        return jsonify({"error": "实验进行中，无法手动操作"}), 409
    if not request.json:
        return jsonify({"error": "无效的 JSON 数据"}), 400

    with exp_manager.simulation_lock:
        num_uavs = request.json.get('num_uavs')
        status_message = sim_manager.start_simulation(num_uavs=num_uavs)
        current_sim_state = sim_manager.get_simulation_state()

    return jsonify({"status_message": status_message, "current_state": current_sim_state})


@app.route('/api/simulation/step', methods=['POST'])
def step_simulation_endpoint():
    if exp_manager.is_running:
        return jsonify({"error": "实验进行中，无法手动操作"}), 409

    with exp_manager.simulation_lock:
        status_message = sim_manager.step_simulation()
        current_sim_state = sim_manager.get_simulation_state()

    return jsonify({"status_message": status_message, "current_state": current_sim_state})


@app.route('/api/simulation/state', methods=['GET'])
def get_simulation_state_endpoint():
    with exp_manager.simulation_lock:
        current_sim_state = sim_manager.get_simulation_state()
    return jsonify(current_sim_state)


@app.route('/api/simulation/stop', methods=['POST'])
def stop_simulation_endpoint():
    with exp_manager.simulation_lock:
        status_message = sim_manager.stop_simulation()
        current_sim_state = sim_manager.get_simulation_state()
    return jsonify({"status_message": status_message, "current_state": current_sim_state})


@app.route('/api/experiment/generate-pairs', methods=['POST'])
def generate_pairs_endpoint():
    if exp_manager.is_running:
        return jsonify({"error": "实验进行中，无法执行此操作"}), 409
    if not request.json:
        return jsonify({"error": "无效的 JSON 数据"}), 400

    with exp_manager.simulation_lock:
        pair_count = request.json.get('pair_count')
        if not isinstance(pair_count, int) or pair_count <= 0:
            return jsonify({"error": "无效的源-目标对数量"}), 400

        sim_manager.start_simulation()
        pairs_data, message = sim_manager.generate_random_pairs_and_paths(pair_count)
        if pairs_data:
            return jsonify({"pairs": pairs_data, "message": message})
        return jsonify({"error": message, "pairs": []}), 404


@app.route('/api/experiment/start', methods=['POST'])
def start_experiment_endpoint():
    if not request.json:
        return jsonify({"error": "无效的 JSON 数据"}), 400

    data = request.json
    try:
        params = {
            'total_rounds': int(data['total_rounds']),
            'pairs_data': data['pairs'],
            'num_uavs': int(data.get('num_uavs', sim_manager.last_uav_count))
        }
        if not isinstance(params['pairs_data'], list):
            raise ValueError("pairs_data 必须是一个列表")
    except (TypeError, ValueError, KeyError) as exc:
        return jsonify({"error": f"无效或缺失的参数: {exc}"}), 400

    success, message = exp_manager.start_experiment(**params)
    if success:
        return jsonify({"message": message})
    return jsonify({"error": message}), 500


@app.route('/api/experiment/status', methods=['GET'])
def get_experiment_status_endpoint():
    status = exp_manager.get_status()
    return jsonify(status)


@app.route('/api/simulation/config', methods=['GET'])
def get_simulation_config_endpoint():
    return jsonify({
        "protocol": simulation_config.ROUTING_MODEL
    })


if __name__ == '__main__':
    print("Starting Flask server for UAV Simulation...")
    app.run(host='0.0.0.0', port=API_DEFAULT_PORT, debug=True)
