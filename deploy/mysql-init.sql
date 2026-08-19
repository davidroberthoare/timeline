-- Grant the app user the ability to create/test databases (pytest needs a
-- dedicated test database). Adjust for your environment in production.
GRANT ALL PRIVILEGES ON *.* TO 'timeline'@'%' WITH GRANT OPTION;
FLUSH PRIVILEGES;
