package com.wildlife.controller;

import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.dao.DataAccessResourceFailureException;
import org.springframework.dao.DataIntegrityViolationException;
import org.springframework.dao.TransientDataAccessException;
import org.springframework.http.*;
import org.springframework.security.access.AccessDeniedException;
import org.springframework.security.core.AuthenticationException;
import org.springframework.transaction.CannotCreateTransactionException;
import org.springframework.web.bind.MethodArgumentNotValidException;
import org.springframework.web.bind.annotation.ExceptionHandler;
import org.springframework.web.bind.annotation.RestControllerAdvice;
import org.springframework.web.context.request.WebRequest;
import org.springframework.web.server.ResponseStatusException;
import org.springframework.web.servlet.mvc.method.annotation.ResponseEntityExceptionHandler;

import java.util.LinkedHashMap;
import java.util.Map;
import java.util.UUID;

/**
 * Every failed request is answered with {"message": …} in plain words. Details of the program never leave the server: an
 * unexpected error is written to the log under a reference, and only that reference is sent.
 */
@RestControllerAdvice
public class RefusalAdvice extends ResponseEntityExceptionHandler {
    private static final Logger log = LoggerFactory.getLogger(RefusalAdvice.class);

    @ExceptionHandler(ResponseStatusException.class)
    public ResponseEntity<Map<String, Object>> refused(ResponseStatusException error) {
        return answer(error.getStatusCode(), error.getReason() == null ? words(error.getStatusCode()) : error.getReason());
    }

    /** Spring Security answers these itself (401 and 403, see SecurityConfig). */
    @ExceptionHandler({AccessDeniedException.class, AuthenticationException.class})
    public void security(RuntimeException error) { throw error; }

    @ExceptionHandler(DataIntegrityViolationException.class)
    public ResponseEntity<Map<String, Object>> conflict(DataIntegrityViolationException error) {
        log.warn("Refused by the database: {}", error.getMostSpecificCause().getMessage());
        return answer(HttpStatus.CONFLICT, words(HttpStatus.CONFLICT));
    }

    @ExceptionHandler({CannotCreateTransactionException.class, DataAccessResourceFailureException.class, TransientDataAccessException.class})
    public ResponseEntity<Map<String, Object>> unavailable(Exception error) {
        log.error("The database cannot be used", error);
        return ResponseEntity.status(HttpStatus.SERVICE_UNAVAILABLE).cacheControl(CacheControl.noStore()).header(HttpHeaders.RETRY_AFTER, "30")
                .body(Map.of("message", words(HttpStatus.SERVICE_UNAVAILABLE)));
    }

    @ExceptionHandler(Exception.class)
    public ResponseEntity<Map<String, Object>> unexpected(Exception error) {
        String reference = UUID.randomUUID().toString().substring(0, 8).toUpperCase(java.util.Locale.ROOT);
        log.error("Unexpected error, reference {}", reference, error);
        return ResponseEntity.internalServerError().cacheControl(CacheControl.noStore())
                .body(Map.of("message", words(HttpStatus.INTERNAL_SERVER_ERROR), "reference", reference));
    }

    @Override
    protected ResponseEntity<Object> handleMethodArgumentNotValid(MethodArgumentNotValidException error, HttpHeaders headers, HttpStatusCode status, WebRequest request) {
        Map<String, String> problems = new LinkedHashMap<>();
        error.getBindingResult().getFieldErrors().forEach(field -> problems.putIfAbsent(field.getField(), field.getDefaultMessage()));
        return new ResponseEntity<>(Map.of("message", "Some values are missing or not valid.", "problems", problems), headers, status);
    }

    /** Everything Spring itself refuses: an unknown address, a wrong method, a body that cannot be read, and so on. */
    @Override
    protected ResponseEntity<Object> handleExceptionInternal(Exception error, Object body, HttpHeaders headers, HttpStatusCode status, WebRequest request) {
        if (status.is5xxServerError()) log.error("Unexpected error", error);
        return new ResponseEntity<>(Map.of("message", words(status)), headers, status);
    }

    private static ResponseEntity<Map<String, Object>> answer(HttpStatusCode status, String message) {
        return ResponseEntity.status(status).cacheControl(CacheControl.noStore()).body(Map.of("message", message));
    }

    static String words(HttpStatusCode status) {
        return switch (status.value()) {
            case 400 -> "The request could not be read. Check the values and try again.";
            case 401 -> "Sign in to continue.";
            case 403 -> "You do not have permission to do this.";
            case 404 -> "This could not be found.";
            case 405, 406, 415 -> "The server does not support this request.";
            case 409 -> "This conflicts with a record that already exists.";
            case 413 -> "The file or text is too large.";
            case 429 -> "Too many requests. Wait a moment and try again.";
            case 503 -> "The service is not available at the moment. Try again shortly.";
            default -> status.is5xxServerError() ? "Something went wrong on our side. Try again in a moment." : "The request was refused.";
        };
    }
}
