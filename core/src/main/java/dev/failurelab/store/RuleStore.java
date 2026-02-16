package dev.failurelab.store;

import dev.failurelab.model.Rule;

import java.util.List;
import java.util.Optional;

public interface RuleStore {

    List<Rule> getAll();

    Optional<Rule> getById(String id);

    Rule add(Rule rule);

    Optional<Rule> update(String id, Rule rule);

    boolean delete(String id);
}
