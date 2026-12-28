package com.wildlife.config;

import org.springframework.boot.CommandLineRunner;
import org.springframework.core.annotation.Order;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.stereotype.Component;

import javax.sql.DataSource;
import java.sql.Connection;
import java.sql.DatabaseMetaData;
import java.sql.ResultSet;

/**
 * Older databases have a required admin_settings.organisation_name column, which the application does not use now. It is
 * made optional, so saving the settings works there; the column and its value are kept. Safe to run on every start.
 */
@Component
@Order(1)
public class SettingsColumnMigration implements CommandLineRunner {
    private final DataSource dataSource;

    public SettingsColumnMigration(DataSource dataSource) { this.dataSource = dataSource; }

    @Override
    public void run(String... args) throws Exception {
        String product;
        try (Connection connection = dataSource.getConnection()) {
            product = connection.getMetaData().getDatabaseProductName().toLowerCase();
            if (!required(connection)) return;
        }
        new JdbcTemplate(dataSource).execute(product.contains("mysql") || product.contains("mariadb")
                ? "ALTER TABLE admin_settings MODIFY organisation_name VARCHAR(120) NULL"
                : "ALTER TABLE admin_settings ALTER COLUMN organisation_name DROP NOT NULL");
    }

    private static boolean required(Connection connection) throws Exception {
        for (String table : new String[]{"admin_settings", "ADMIN_SETTINGS"}) {
            for (String column : new String[]{"organisation_name", "ORGANISATION_NAME"}) {
                try (ResultSet columns = connection.getMetaData().getColumns(connection.getCatalog(), null, table, column)) {
                    if (columns.next()) return columns.getInt("NULLABLE") == DatabaseMetaData.columnNoNulls;
                }
            }
        }
        return false;
    }
}
