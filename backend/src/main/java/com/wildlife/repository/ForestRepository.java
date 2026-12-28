package com.wildlife.repository;

import com.wildlife.entity.Forest;
import org.springframework.data.jpa.repository.JpaRepository;

public interface ForestRepository extends JpaRepository<Forest, String> { }
