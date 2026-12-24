//! Bounded transactional Undo/Redo ring buffer for SceneIr snapshots.

#[derive(Debug, Clone)]
pub struct HistoryRing<T: Clone> {
    capacity: usize,
    entries: Vec<T>,
    cursor: usize,
}

impl<T: Clone> HistoryRing<T> {
    pub fn new(initial: T, capacity: usize) -> Self {
        let cap = capacity.max(2);
        Self {
            capacity: cap,
            entries: vec![initial],
            cursor: 0,
        }
    }

    pub fn current(&self) -> &T {
        &self.entries[self.cursor]
    }

    pub fn push(&mut self, value: T) {
        if self.cursor + 1 < self.entries.len() {
            self.entries.truncate(self.cursor + 1);
        }
        if self.entries.len() == self.capacity {
            self.entries.remove(0);
        } else {
            self.cursor += 1;
        }
        self.entries.push(value);
        self.cursor = self.entries.len() - 1;
    }

    pub fn undo(&mut self) -> Option<&T> {
        if self.cursor == 0 {
            return None;
        }
        self.cursor -= 1;
        Some(&self.entries[self.cursor])
    }

    pub fn redo(&mut self) -> Option<&T> {
        if self.cursor + 1 >= self.entries.len() {
            return None;
        }
        self.cursor += 1;
        Some(&self.entries[self.cursor])
    }

    pub fn can_undo(&self) -> bool {
        self.cursor > 0
    }

    pub fn can_redo(&self) -> bool {
        self.cursor + 1 < self.entries.len()
    }

    pub fn len(&self) -> usize {
        self.entries.len()
    }

    pub fn is_empty(&self) -> bool {
        self.entries.is_empty()
    }
}
