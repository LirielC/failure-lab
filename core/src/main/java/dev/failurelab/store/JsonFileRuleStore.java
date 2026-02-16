package dev.failurelab.store;

import com.google.gson.Gson;
import com.google.gson.GsonBuilder;
import com.google.gson.reflect.TypeToken;
import dev.failurelab.engine.faults.FaultConfig;
import dev.failurelab.model.Rule;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;

import java.io.IOException;
import java.lang.reflect.Type;
import java.nio.file.Files;
import java.nio.file.Path;
import java.nio.file.StandardCopyOption;
import java.util.*;
import java.util.concurrent.locks.ReentrantReadWriteLock;

public class JsonFileRuleStore implements RuleStore {

    private static final Logger log = LoggerFactory.getLogger(JsonFileRuleStore.class);
    private static final Type RULE_LIST_TYPE = new TypeToken<List<Rule>>() {}.getType();

    private final Path filePath;
    private final Gson gson;
    private final ReentrantReadWriteLock lock = new ReentrantReadWriteLock();
    private final List<Rule> rules = new ArrayList<>();

    public JsonFileRuleStore(Path filePath) {
        this.filePath = filePath;
        this.gson = new GsonBuilder()
                .setPrettyPrinting()
                .registerTypeAdapter(FaultConfig.class, new FaultConfigAdapter())
                .create();
        load();
    }

    private void load() {
        lock.writeLock().lock();
        try {
            if (Files.exists(filePath)) {
                String json = Files.readString(filePath);
                List<Rule> loaded = gson.fromJson(json, RULE_LIST_TYPE);
                if (loaded != null) {
                    rules.clear();
                    rules.addAll(loaded);
                    log.info("Loaded {} rules from {}", rules.size(), filePath);
                }
            } else {
                log.info("No rules file found at {}, starting empty", filePath);
            }
        } catch (IOException e) {
            log.error("Failed to load rules from {}", filePath, e);
        } finally {
            lock.writeLock().unlock();
        }
    }

    private void persist() {
        try {
            Files.createDirectories(filePath.getParent());
            Path tmp = filePath.resolveSibling(filePath.getFileName() + ".tmp");
            Files.writeString(tmp, gson.toJson(rules, RULE_LIST_TYPE));
            Files.move(tmp, filePath, StandardCopyOption.REPLACE_EXISTING, StandardCopyOption.ATOMIC_MOVE);
        } catch (IOException e) {
            log.error("Failed to persist rules to {}", filePath, e);
        }
    }

    @Override
    public List<Rule> getAll() {
        lock.readLock().lock();
        try {
            return List.copyOf(rules);
        } finally {
            lock.readLock().unlock();
        }
    }

    @Override
    public Optional<Rule> getById(String id) {
        lock.readLock().lock();
        try {
            return rules.stream().filter(r -> r.id().equals(id)).findFirst();
        } finally {
            lock.readLock().unlock();
        }
    }

    @Override
    public Rule add(Rule rule) {
        Rule withId = new Rule(
                UUID.randomUUID().toString(),
                rule.host(),
                rule.pathPrefix(),
                rule.method(),
                rule.headerKey(),
                rule.headerValue(),
                rule.fault(),
                rule.enabled()
        );
        lock.writeLock().lock();
        try {
            rules.add(withId);
            persist();
        } finally {
            lock.writeLock().unlock();
        }
        return withId;
    }

    @Override
    public Optional<Rule> update(String id, Rule rule) {
        lock.writeLock().lock();
        try {
            for (int i = 0; i < rules.size(); i++) {
                if (rules.get(i).id().equals(id)) {
                    Rule updated = new Rule(
                            id,
                            rule.host(),
                            rule.pathPrefix(),
                            rule.method(),
                            rule.headerKey(),
                            rule.headerValue(),
                            rule.fault(),
                            rule.enabled()
                    );
                    rules.set(i, updated);
                    persist();
                    return Optional.of(updated);
                }
            }
            return Optional.empty();
        } finally {
            lock.writeLock().unlock();
        }
    }

    @Override
    public boolean delete(String id) {
        lock.writeLock().lock();
        try {
            boolean removed = rules.removeIf(r -> r.id().equals(id));
            if (removed) {
                persist();
            }
            return removed;
        } finally {
            lock.writeLock().unlock();
        }
    }
}
