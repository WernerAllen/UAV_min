from protocols.mtp_protocol import MTPRoutingModel
from protocols.ptp_protocol import PTPRoutingModel


class DHyTPRoutingModel:
    """
    Lightweight DHyTP implementation.

    During the tree-build window it routes with PTP. Once the window completes,
    it switches to the simplified MTP implementation. Pruning and path-merge
    logic has been removed.
    """

    def __init__(self, uav_map):
        self.uav_map = uav_map
        self.mtp = MTPRoutingModel(uav_map)
        self.ptp = PTPRoutingModel(uav_map)
        self.reset_protocol_state()

    def reset_protocol_state(self):
        self.use_mtp = False
        self.tree_construction_started = False
        self.destination_list = []
        self.tree_build_progress = 0.0
        self.tree_build_start_time = None
        self.min_tree_build_time = 0.3
        self.tree_ready = False
        self.virtual_trees = {}
        self.root_nodes = []
        self.root_groups = []
        self.last_update_time = None
        self.mtp.reset_protocol_state()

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
        node_factor = min(0.4, len(self.uav_map) * 0.0015)
        destination_factor = min(0.5, len(self.destination_list) * 0.04)
        return max(0.15, 0.15 + node_factor + destination_factor)

    def build_virtual_tree_structures(self, destination_ids=None, source_id=None):
        normalized = self._normalize_destinations(destination_ids)
        if normalized:
            self.destination_list = normalized

        self.root_nodes = list(self.destination_list)
        self.root_groups = [[root_id] for root_id in self.root_nodes]
        self.virtual_trees = {root_id: {root_id: None} for root_id in self.root_nodes}
        return self.virtual_trees

    def _build_enhanced_virtual_trees(self, source_id=None):
        return self.build_virtual_tree_structures(self.destination_list, source_id=source_id)

    def _activate_mtp_mode(self):
        self.use_mtp = True
        self.tree_ready = True

        self.mtp.reset_protocol_state()
        self.mtp.destination_list = list(self.destination_list)
        self.mtp.tree_construction_started = bool(self.destination_list)
        self.mtp.tree_build_start_time = self.tree_build_start_time
        self.mtp.min_tree_build_time = self.min_tree_build_time
        self.mtp.tree_build_progress = 1.0
        self.mtp.tree_ready = True
        self.mtp.build_virtual_tree_structures(self.destination_list)

        self.virtual_trees = self.mtp.virtual_trees
        self.root_nodes = self.mtp.root_nodes
        self.root_groups = [[root_id] for root_id in self.root_nodes]

    def update_protocol_status(self, destination_ids=None, sim_time=None):
        current_time = sim_time if sim_time is not None else 0.0
        normalized = self._normalize_destinations(destination_ids)

        if normalized is not None:
            should_restart = (not self.tree_construction_started) or (normalized != self.destination_list)
            if should_restart:
                self.destination_list = normalized
                self.tree_construction_started = bool(self.destination_list)
                self.use_mtp = False
                self.tree_ready = False
                self.tree_build_progress = 0.0
                self.tree_build_start_time = current_time
                self.last_update_time = current_time
                self.min_tree_build_time = self._estimate_build_time()
                self.build_virtual_tree_structures(self.destination_list)

        if not self.tree_construction_started:
            return

        if self.use_mtp:
            self.mtp.update_protocol_status(None, current_time)
            self.tree_build_progress = self.mtp.tree_build_progress
            self.tree_ready = self.mtp.tree_ready
            self.virtual_trees = self.mtp.virtual_trees
            self.root_nodes = self.mtp.root_nodes
            return

        start_time = self.tree_build_start_time if self.tree_build_start_time is not None else current_time
        elapsed_time = max(0.0, current_time - start_time)
        build_time = max(self.min_tree_build_time, 1e-6)
        self.tree_build_progress = min(1.0, elapsed_time / build_time)
        self.last_update_time = current_time

        if self.tree_build_progress >= 1.0:
            self._activate_mtp_mode()

    def select_next_hop(self, current_uav, candidate_neighbors, destination_id=None, packet=None, sim_time=None):
        if destination_id is None and packet is not None:
            destination_id = getattr(packet, 'destination_id', None)

        if self.use_mtp or self.tree_ready:
            return self.mtp.select_next_hop(
                current_uav,
                candidate_neighbors,
                packet=packet,
                sim_time=sim_time,
                destination_id=destination_id,
            )

        dest_uav = self.uav_map.get(destination_id)
        if dest_uav is None or not candidate_neighbors:
            return None, float('-inf')

        return self.ptp.select_next_hop_with_utility(current_uav, dest_uav, candidate_neighbors)

    def get_link_base_delay(self, uav1, uav2):
        return self.ptp.get_link_base_delay(uav1, uav2)

    def are_vectors_concurrent(self, p1, q1, p2, q2):
        return self.ptp.are_vectors_concurrent(p1, q1, p2, q2)

    def calculate_concurrent_region_delay(self, vec1_p1, vec1_q1, vec2_p2, vec2_q2):
        return self.ptp.calculate_concurrent_region_delay(vec1_p1, vec1_q1, vec2_p2, vec2_q2)

    def _self_heal_virtual_trees(self):
        return

    def _update_congestion_info(self):
        return
