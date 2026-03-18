import math
import random
from collections import deque

from simulation_config import MAX_X, MAX_Y, MAX_SPEED, MIN_DIRECTION_TIME, MIN_SPEED, MAX_DIRECTION_TIME


class UAV:
    _id_counter = 0

    @classmethod
    def _generate_id(cls):
        cls._id_counter += 1
        return cls._id_counter

    @classmethod
    def reset_id_counter(cls):
        cls._id_counter = 0

    def __init__(self, color):
        self.id = self._generate_id()
        self.x = random.uniform(0, MAX_X)
        self.y = random.uniform(0, MAX_Y)
        self.z = random.uniform(20, 80)
        self.color = color
        self.tx_queue = deque()
        self.is_transmitting_now = False

        self.current_angle = 0.0
        self.time_to_change_direction = 0.0
        self._set_new_direction()

    def _set_new_direction(self):
        self.current_angle = random.uniform(0, 2 * math.pi)
        self.time_to_change_direction = random.uniform(MIN_DIRECTION_TIME, MAX_DIRECTION_TIME)

    def update_state(self, time_increment):
        self.time_to_change_direction -= time_increment
        if self.time_to_change_direction <= 0:
            self._set_new_direction()

        speed = random.uniform(MIN_SPEED, MAX_SPEED)
        move_dist = speed * time_increment

        self.x += move_dist * math.cos(self.current_angle)
        self.y += move_dist * math.sin(self.current_angle)

        if self.x <= 0 or self.x >= MAX_X:
            self.x = max(0, min(self.x, MAX_X))
            self.current_angle = math.pi - self.current_angle

        if self.y <= 0 or self.y >= MAX_Y:
            self.y = max(0, min(self.y, MAX_Y))
            self.current_angle = -self.current_angle

        self.current_angle %= (2 * math.pi)

    def add_packet_to_queue(self, packet):
        self.tx_queue.append(packet)

    def get_data_for_api(self):
        return {
            "id": self.id,
            "x": self.x,
            "y": self.y,
            "z": self.z,
            "color": self.color,
            "tx_queue_size": len(self.tx_queue),
        }

    def __lt__(self, other):
        if not isinstance(other, UAV):
            return NotImplemented
        return self.id < other.id

    def __le__(self, other):
        if not isinstance(other, UAV):
            return NotImplemented
        return self.id <= other.id

    def __gt__(self, other):
        if not isinstance(other, UAV):
            return NotImplemented
        return self.id > other.id

    def __ge__(self, other):
        if not isinstance(other, UAV):
            return NotImplemented
        return self.id >= other.id

    def __eq__(self, other):
        if not isinstance(other, UAV):
            return NotImplemented
        return self.id == other.id

    def __ne__(self, other):
        if not isinstance(other, UAV):
            return NotImplemented
        return self.id != other.id

    def __hash__(self):
        return hash(self.id)
