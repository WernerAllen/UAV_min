import math

from protocols.ptp_protocol import PTPRoutingModel


class MTPRoutingModel:
    """
    Lightweight MTP implementation with tree-build timing only.

    Pruning and path-merge logic has been removed. The remaining behavior keeps
    the public interface expected by the simulation and MAC layers.
    """

    ETX_UPDATE_THRESHOLD = 0.3

    def __init__(self, uav_map):
        self.uav_map = uav_map
        self.ptp = PTPRoutingModel(uav_map)
        self.packet_count = 0
        self.use_mtp = True
        self.reset_protocol_state()

    def reset_protocol_state(self):
        self.virtual_trees = {}
        self.root_nodes = []
        self.destination_list = []
        self.tree_construction_started = False
        self.tree_ready = False
        self.tree_build_progress = 0.0
        self.tree_build_start_time = None
        self.min_tree_build_time = 0.4
        self.last_update_time = None

    def _normalize_destinations(self, destination_ids):
        if destination_ids is None:
            return None

        if not isinstance(destination_ids, list):
            destination_ids = [destination_ids]

        normalized = []
        seen = set()
        for dest_id in destination_ids:
            if dest_id in self.uav_map and dest_id not in seen:
                normalized.append(dest_id)
                seen.add(dest_id)
        return normalized

    def _estimate_build_time(self):
        node_factor = min(0.6, len(self.uav_map) * 0.002)
        destination_factor = min(0.6, len(self.destination_list) * 0.05)
        return max(0.2, 0.2 + node_factor + destination_factor)

    def build_virtual_tree_structures(self, destination_ids=None, source_id=None):
        normalized = self._normalize_destinations(destination_ids)
        if normalized:
            self.destination_list = normalized

        self.root_nodes = list(self.destination_list)
        self.virtual_trees = {root_id: {root_id: None} for root_id in self.root_nodes}
        return self.virtual_trees

    def update_protocol_status(self, destination_ids=None, sim_time=None):
        current_time = sim_time if sim_time is not None else 0.0
        normalized = self._normalize_destinations(destination_ids)

        if normalized is not None:
            should_restart = (not self.tree_construction_started) or (normalized != self.destination_list)
            if should_restart:
                self.destination_list = normalized
                self.tree_construction_started = bool(self.destination_list)
                self.tree_ready = False
                self.tree_build_progress = 0.0
                self.tree_build_start_time = current_time
                self.last_update_time = current_time
                self.min_tree_build_time = self._estimate_build_time()
                self.build_virtual_tree_structures(self.destination_list)

        if not self.tree_construction_started:
            return

        if self.tree_ready:
            if not self.virtual_trees:
                self.build_virtual_tree_structures(self.destination_list)
            return

        start_time = self.tree_build_start_time if self.tree_build_start_time is not None else current_time
        elapsed_time = max(0.0, current_time - start_time)
        build_time = max(self.min_tree_build_time, 1e-6)
        self.tree_build_progress = min(1.0, elapsed_time / build_time)
        self.last_update_time = current_time

        if self.tree_build_progress >= 1.0:
            self.tree_ready = True
            self.build_virtual_tree_structures(self.destination_list)

    def select_next_hop(self, current_uav, candidate_neighbors, layer=0, packet=None, sim_time=None, destination_id=None):
        if destination_id is None and packet is not None:
            destination_id = getattr(packet, 'destination_id', None)

        dest_uav = self.uav_map.get(destination_id)
        if dest_uav is None or not candidate_neighbors:
            return None, -math.inf

        return self.ptp.select_next_hop_with_utility(current_uav, dest_uav, candidate_neighbors)

    def get_link_base_delay(self, uav1, uav2):
        return self.ptp.get_link_base_delay(uav1, uav2)

    def are_vectors_concurrent(self, p1, q1, p2, q2):
        return self.ptp.are_vectors_concurrent(p1, q1, p2, q2)

    def calculate_concurrent_region_delay(self, vec1_p1, vec1_q1, vec2_p2, vec2_q2):
        return self.ptp.calculate_concurrent_region_delay(vec1_p1, vec1_q1, vec2_p2, vec2_q2)

    def self_heal_virtual_trees(self):
        return

    def update_congestion_info(self):
        return
