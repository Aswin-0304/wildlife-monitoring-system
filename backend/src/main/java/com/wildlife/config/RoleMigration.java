package com.wildlife.config;

import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.boot.CommandLineRunner;
import org.springframework.core.annotation.Order;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.stereotype.Component;

import javax.sql.DataSource;
import java.sql.Connection;
import java.sql.ResultSet;

/**
 * Moves accounts made before the four-role model to it: ADMIN becomes EXECUTIVE_ADMIN and FOREST_OFFICER becomes RANGER.
 * Older databases may store the role in an enum column that only allows the two old names, so it is first widened to
 * text. Runs before anything reads an account, does nothing once done, and is safe to run on every start.
 */
@Component
@Order(1)
public class RoleMigration implements CommandLineRunner {
    private static final Logger log = LoggerFactory.getLogger(RoleMigration.class);
    private final DataSource dataSource;
    private final JdbcTemplate jdbc;

    public RoleMigration(DataSource dataSource) {
        this.dataSource = dataSource;
        this.jdbc = new JdbcTemplate(dataSource);
    }

    @Override
    public void run(String... args) throws Exception {
        String product, columnType;
        try (Connection connection = dataSource.getConnection()) {
            product = connection.getMetaData().getDatabaseProductName().toLowerCase();
            columnType = columnType(connection);
        }
        if (columnType == null) return; // no users table yet: it is created with a text column
        if (!columnType.contains("char")) {
            jdbc.execute(product.contains("mysql") || product.contains("mariadb")
                    ? "ALTER TABLE users MODIFY user_role VARCHAR(32) NOT NULL"
                    : "ALTER TABLE users ALTER COLUMN user_role VARCHAR(32)");
            log.info("Widened users.user_role from {} to VARCHAR(32).", columnType);
        }
        int admins = jdbc.update("UPDATE users SET user_role = 'EXECUTIVE_ADMIN' WHERE user_role = 'ADMIN'");
        int rangers = jdbc.update("UPDATE users SET user_role = 'RANGER' WHERE user_role = 'FOREST_OFFICER'");
        if (admins + rangers > 0) log.info("Moved {} admin and {} forest officer accounts to the four-role model.", admins, rangers);
    }

    private static String columnType(Connection connection) throws Exception {
        for (String table : new String[]{"users", "USERS"}) {
            for (String column : new String[]{"user_role", "USER_ROLE"}) {
                try (ResultSet columns = connection.getMetaData().getColumns(connection.getCatalog(), null, table, column)) {
                    if (columns.next()) return columns.getString("TYPE_NAME").toLowerCase();
                }
            }
        }
        return null;
    }
}
