@smoke @flow:auth-login
Feature: Demo advisor login

  The demo workspace uses one shared password. A successful login opens the
  claims desk. A failed login stays on the page and shows the standard error.

  Scenario: Advisor signs in and keeps the session
    Given I am on the login page
    When I sign in with the demo password
    Then I see the claims desk
    When I reload the page
    Then I still see the claims desk

  Scenario: Wrong password shows the standard error
    Given I am on the login page
    When I sign in with "not-the-demo-password"
    Then I see "Wrong password. Use the demo password from the submission email."
