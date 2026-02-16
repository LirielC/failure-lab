package dev.failurelab.observe;

import dev.failurelab.model.RequestEvent;

import java.util.ArrayList;
import java.util.List;
import java.util.concurrent.atomic.AtomicInteger;

public class EventRingBuffer {

    private final RequestEvent[] buffer;
    private final int capacity;
    private final AtomicInteger writeIndex = new AtomicInteger(0);
    private final AtomicInteger size = new AtomicInteger(0);

    public EventRingBuffer(int capacity) {
        this.capacity = capacity;
        this.buffer = new RequestEvent[capacity];
    }

    public void record(RequestEvent event) {
        int index = writeIndex.getAndUpdate(i -> (i + 1) % capacity);
        buffer[index] = event;
        size.updateAndGet(s -> Math.min(s + 1, capacity));
    }

    public List<RequestEvent> getRecent(int count) {
        int currentSize = size.get();
        int n = Math.min(count, currentSize);
        List<RequestEvent> result = new ArrayList<>(n);

        int currentWrite = writeIndex.get();
        for (int i = 0; i < n; i++) {
            int index = (currentWrite - 1 - i + capacity) % capacity;
            RequestEvent event = buffer[index];
            if (event != null) {
                result.add(event);
            }
        }
        return result;
    }

    public List<RequestEvent> getAll() {
        return getRecent(size.get());
    }
}
