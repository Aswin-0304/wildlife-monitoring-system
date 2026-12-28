package com.wildlife.repository;

import com.wildlife.entity.DeviceRecord;
import org.springframework.data.jpa.repository.JpaRepository;

public interface DeviceRecordRepository extends JpaRepository<DeviceRecord, String> {
    java.util.List<DeviceRecord> findByStationId(String stationId);
}
